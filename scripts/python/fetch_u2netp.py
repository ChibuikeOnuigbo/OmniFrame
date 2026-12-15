"""Install rembg's optional U²-NetP ONNX locally for RotoMask. See docs/U2NETP.md."""

from hashlib import sha256
from pathlib import Path
from urllib.request import urlopen

URL = "https://github.com/danielgatis/rembg/releases/download/v0.0.0/u2netp.onnx"
SIZE = 4_574_861
SHA256 = "309c8469258dda742793dce0ebea8e6dd393174f89934733ecc8b14c76f4ddd8"
MODEL = Path(__file__).resolve().parents[2] / "public/models/u2netp.onnx"


def verify(data: bytes) -> None:
    if len(data) != SIZE or sha256(data).hexdigest() != SHA256:
        raise SystemExit("U²-NetP size or SHA-256 mismatch. No files changed.")


def main() -> None:
    if MODEL.exists():
        with MODEL.open("rb") as model:
            verify(model.read(SIZE + 1))
        print(f"Verified existing {MODEL}")
        return

    print(f"Downloading {URL}")
    with urlopen(URL, timeout=60) as response:
        data = response.read(SIZE + 1)
    verify(data)
    MODEL.parent.mkdir(parents=True, exist_ok=True)
    with MODEL.open("xb") as model:
        model.write(data)
    print(f"Installed {MODEL} (SHA-256 {SHA256})")


if __name__ == "__main__":
    main()
