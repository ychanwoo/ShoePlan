"""Train and export an offline outsole candidate into a new experiment directory."""
import argparse
import json
from pathlib import Path
import shutil

import torch
from ultralytics import YOLO, __version__


def run(dataset, checkpoint, output, device, epochs):
    output.mkdir()
    # Keep Ultralytics' exported file away from the original checkpoint.
    local_checkpoint = output / "starting-weights.pt"
    shutil.copyfile(checkpoint, local_checkpoint)
    model = YOLO(str(local_checkpoint))
    expected_names = {0: "inside", 1: "insufficient", 2: "neutral", 3: "outside"}
    if model.names != expected_names:
        raise ValueError("Starting weights do not match the ShoePlan class order")
    if device == "auto":
        device = "0" if torch.cuda.is_available() else "mps" if torch.backends.mps.is_available() else "cpu"
    torch.set_num_threads(4)
    torch.set_num_interop_threads(1)
    (output / "candidate-config.json").write_text(json.dumps({
        "device": device, "epochs": epochs, "ultralytics": __version__,
        "checkpointVersion": model.ckpt.get("version"),
        "checkpointData": model.ckpt.get("train_args", {}).get("data"),
    }, indent=2) + "\n")
    model.train(data=str(dataset), device=device, epochs=epochs, imgsz=384, batch=12,
                freeze=len(model.model.model) - 1, optimizer="AdamW", lr0=0.0005,
                workers=0, seed=42, deterministic=False, warmup_epochs=0.5,
                mosaic=0, mixup=0, fliplr=0, flipud=0, amp=False, plots=False,
                project=str(output), name="training", max_det=300)
    best = YOLO(str(output / "training" / "weights" / "best.pt"))
    exported = Path(best.export(format="onnx", imgsz=768, batch=1, dynamic=False,
                                nms=False, max_det=300, simplify=False, opset=17, device="cpu"))
    shutil.copyfile(exported, output / "candidate.onnx")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data", type=Path, required=True)
    parser.add_argument("--checkpoint", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--device", default="auto")
    parser.add_argument("--epochs", type=int, default=4)
    args = parser.parse_args()
    if args.epochs < 1:
        parser.error("--epochs must be positive")
    run(args.data.resolve(), args.checkpoint.resolve(), args.output.resolve(), args.device, args.epochs)
