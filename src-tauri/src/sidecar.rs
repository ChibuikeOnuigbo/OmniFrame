//! Local inference only. Never search the directory OmniFrame was launched from.
use std::env;
use std::io::Write;
#[cfg(any(dev, test))]
use std::path::Path;
use std::path::PathBuf;
use std::process::{Command, Stdio};

pub struct Assets {
    models: PathBuf,
    scripts: PathBuf,
}

impl Assets {
    #[cfg_attr(dev, allow(dead_code))]
    pub fn bundled(resources: PathBuf) -> Self {
        Self {
            models: resources.join("models"),
            scripts: resources.join("scripts"),
        }
    }

    #[cfg(any(dev, test))]
    pub fn checkout() -> Self {
        let root = Path::new(env!("CARGO_MANIFEST_DIR")).parent().unwrap();
        Self {
            models: root.join("public/models"),
            scripts: root.join("scripts/python"),
        }
    }

    pub fn roto(&self, frame: &[u8], model: &str) -> Result<String, String> {
        // IPC only accepts the local saliency models. Imported models and
        // prompt-based SAM use the web runtime.
        match model {
            "omni-roto-general-v1.onnx"
            | "omni-roto-human-v1.onnx"
            | "omni-roto-anime-v1.onnx"
            | "omni-roto-hair-v1.onnx"
            | "u2netp.onnx" => (),
            _ => return Err("unsupported desktop roto model".into()),
        }
        let png = self.run("roto_onnx.py", model, frame, &[])?;
        String::from_utf8(png).map_err(|e| e.to_string())
    }

    pub fn denoise(&self, wav: &[u8], strength: f64) -> Result<Vec<u8>, String> {
        self.run(
            "denoise_onnx.py",
            "omni-denoise-v1.onnx",
            wav,
            &["--strength", &strength.clamp(0.0, 1.0).to_string()],
        )
    }

    fn run(
        &self,
        script: &str,
        model: &str,
        input: &[u8],
        args: &[&str],
    ) -> Result<Vec<u8>, String> {
        let script = self.scripts.join(script);
        let model = self.models.join(model);
        for file in [&script, &model] {
            if !file.is_absolute() || !file.is_file() {
                return Err(format!("missing desktop resource: {}", file.display()));
            }
        }
        // Resolve Python from absolute PATH entries, excluding implicit Windows
        // working-directory search. -E ignores PYTHONPATH (including ".").
        let python = python_path(&env::var_os("PATH").unwrap_or_default())
            .ok_or("Python 3 not found on PATH")?;
        let mut command = Command::new(python);
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            // Keep Python's output on the existing pipes without flashing a console.
            const CREATE_NO_WINDOW: u32 = 0x0800_0000;
            command.creation_flags(CREATE_NO_WINDOW);
        }
        let mut child = command
            .current_dir(&self.scripts)
            .args(["-E", "-B"])
            .arg(script)
            .arg("--model")
            .arg(model)
            .args(args)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .spawn()
            .map_err(|e| format!("failed to spawn Python sidecar: {e}"))?;

        // Reap the child and retain its diagnostics even on an early pipe close.
        let write = child
            .stdin
            .take()
            .ok_or("sidecar stdin unavailable")?
            .write_all(input);
        let out = child
            .wait_with_output()
            .map_err(|e| format!("sidecar wait failed: {e}"))?;
        if !out.status.success() {
            return Err(format!(
                "sidecar failed: {}",
                String::from_utf8_lossy(&out.stderr)
            ));
        }
        write.map_err(|e| format!("sidecar write failed: {e}"))?;
        Ok(out.stdout)
    }
}

fn python_path(path: &std::ffi::OsStr) -> Option<PathBuf> {
    let name = if cfg!(windows) {
        "python.exe"
    } else {
        "python3"
    };
    env::split_paths(path)
        .filter(|p| p.is_absolute())
        .map(|p| p.join(name))
        .find(|p| p.is_file())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reject_paths_and_unrelated_models() {
        let assets = Assets::checkout();
        for model in [
            "../x.onnx",
            "C:x.onnx",
            "/x.onnx",
            "x\\a.onnx",
            "omni-denoise-v1.onnx",
            "u2netp.onnx:stream",
        ] {
            assert_eq!(
                assets.roto(&[], model).unwrap_err(),
                "unsupported desktop roto model"
            );
        }
        assert!(python_path(&env::join_paths([".", "", "relative"]).unwrap()).is_none());
    }

    #[test]
    fn source_and_bundle_layouts() {
        let dev = Assets::checkout();
        assert!(dev.models.join("omni-denoise-v1.onnx").is_file());
        assert!(dev.scripts.join("roto_onnx.py").is_file());
        let bundled = Assets::bundled(PathBuf::from("install"));
        assert_eq!(bundled.models, Path::new("install/models"));
        assert_eq!(bundled.scripts, Path::new("install/scripts"));
    }
}
