"""Check the exported animations without requiring source videos."""
from pathlib import Path

import cv2

for preset in ("EZ", "HD", "IN", "AT"):
    path = Path("previews") / f"{preset}-replica.mp4"
    video = cv2.VideoCapture(str(path))
    try:
        assert video.isOpened(), path
        assert video.get(cv2.CAP_PROP_FRAME_COUNT) == 522, path
        assert video.get(cv2.CAP_PROP_FPS) == 30, path
        assert video.get(cv2.CAP_PROP_FRAME_WIDTH) == 960, path
        assert video.get(cv2.CAP_PROP_FRAME_HEIGHT) == 720, path
    finally:
        video.release()
