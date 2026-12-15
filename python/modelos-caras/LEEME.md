# Modelo de caras (YuNet)

OpenCV 5 ya no trae los detectores Haar que usa `python/caras.py` con OpenCV 4. Con OpenCV 5, «Que no tape la cara»
usa YuNet, el detector de caras de OpenCV, y su modelo va aquí:

    python/modelos-caras/face_detection_yunet_2023mar.onnx

Es un archivo de unos 230 KB, con licencia MIT, del OpenCV Model Zoo (carpeta `models/face_detection_yunet`, publicado
en GitHub y en Hugging Face por OpenCV). Necesita OpenCV 4.8 o más nuevo.
