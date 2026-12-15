// Minimal stdin/stdout adapter for desktop-sidecar-inference.py.
#[path = "../src-tauri/src/sidecar.rs"]
mod sidecar;

fn main() {
    let mut args = std::env::args().skip(1);
    let assets = match args.next().unwrap().as_str() {
        "dev" => sidecar::Assets::checkout(),
        root => sidecar::Assets::bundled(root.into()),
    };
    let mut input = Vec::new();
    std::io::Read::read_to_end(&mut std::io::stdin(), &mut input).unwrap();
    let output = match args.next() {
        Some(model) => assets.roto(&input, &model).unwrap().into_bytes(),
        None => assets.denoise(&input, 0.92).unwrap(),
    };
    std::io::Write::write_all(&mut std::io::stdout(), &output).unwrap();
}
