import fiftyone as fo
from ultralytics import YOLO
from pathlib import Path

ROOT = Path(__file__).resolve().parent
MODEL_PATH = ROOT.parent / "ai-server" / "V2_best.pt"

def main():
    if not MODEL_PATH.is_file():
        raise FileNotFoundError(f"Không tìm thấy model: {MODEL_PATH}")
    print("Model đánh giá:", MODEL_PATH)
    dataset = fo.Dataset.from_dir(
        dataset_dir=str(ROOT),
        yaml_path=str(ROOT / "data.yaml"),
        dataset_type=fo.types.YOLOv5Dataset,
        split="val",
    )

    if len(dataset) == 0:
        raise RuntimeError("Không tìm thấy ảnh đánh giá. Kiểm tra đường dẫn val trong data.yaml.")

    model = YOLO(str(MODEL_PATH))
    dataset.apply_model(model, label_field="predictions")

    results = dataset.evaluate_detections(
        "predictions",
        gt_field="ground_truth",
        eval_key="eval",
        compute_mAP=True,
    )

    results.print_report()
    print("mAP:", results.mAP())

    session = fo.launch_app(dataset)
    session.wait()

if __name__ == "__main__":
    main()
