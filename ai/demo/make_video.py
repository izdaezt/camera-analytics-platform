"""Dựng video mẫu một người đi ngang rồi nén H.264 để mediamtx phát thẳng.

    python demo/make_video.py <tệp ra .mp4>
    ffmpeg -i <tệp ra> -c:v libx264 -profile:v baseline -pix_fmt yuv420p -g 15 -bf 0 -crf 26 -an demo/walk.mp4
"""

import sys

import cv2

import scene

out = cv2.VideoWriter(sys.argv[1], cv2.VideoWriter_fourcc(*"mp4v"), scene.FPS, (scene.W, scene.H))
for i in range(int(scene.LOOP_SECONDS * scene.FPS)):
    out.write(scene.demo_frame(i / scene.FPS))
out.release()
