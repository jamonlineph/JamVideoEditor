# Fonts, models and other files from elsewhere

Everything in the apps that was not made for JamCut, with its source and licence. Add a row with every new file.

## On-device models

Downloaded when an app is built (`scripts/fetch-models.mjs`), checked against the SHA-256 in `packages/engine/src/modelList.ts`, and included unchanged. The licence texts ship with the app as `models/LICENSES.txt`.

| File | What it does | Author and source | Licence |
|---|---|---|---|
| `whisper-base-*` (4 files) | Captions and transcripts | OpenAI, [Whisper](https://github.com/openai/whisper); [ONNX export](https://huggingface.co/onnx-community/whisper-base) | MIT |
| `ultraface-RFB-320.onnx` | Finds faces | linzai, [Ultra-Light-Fast-Generic-Face-Detector-1MB](https://github.com/Linzaer/Ultra-Light-Fast-Generic-Face-Detector-1MB) | MIT |
| `ssd_mobilenet_v1_12.onnx` | Finds people | TensorFlow authors, [TensorFlow models](https://github.com/tensorflow/models); [ONNX export](https://huggingface.co/onnxmodelzoo/ssd_mobilenet_v1_12) | Apache 2.0 |
| `u2netp.onnx` | Cuts out the main subject | Xuebin Qin and others, [U²-Net](https://github.com/xuebinqin/U-2-Net); [ONNX export](https://github.com/danielgatis/rembg) | Apache 2.0 |
| `modnet_quantized.onnx` | Cuts out people | Zhanghan Ke and others, [MODNet](https://github.com/ZHKKKe/MODNet); [ONNX export](https://huggingface.co/Xenova/modnet) | Apache 2.0 |
| `wespeaker_en_voxceleb_CAM++.onnx` | Tells speakers apart | WeSpeaker authors, [WeSpeaker](https://github.com/wenet-e2e/wespeaker), trained on VoxCeleb; [ONNX export](https://github.com/k2-fsa/sherpa-onnx/releases/tag/speaker-recongition-models) | CC BY 4.0 |

## Fonts

In `packages/renderer/fonts`, each with its licence file.

| Font | Licence |
|---|---|
| Bebas Neue, IBM Plex Mono, Inter, Source Serif 4 | SIL OFL 1.1 |

## Programs

FFmpeg, Node.js, eSpeak NG and the libraries they use are described in the [README](../README.md).
