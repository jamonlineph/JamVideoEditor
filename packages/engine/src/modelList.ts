/**
 * The on-device models that ship inside the apps. Data only, no imports: scripts/fetch-models.mjs reads
 * this file to download them when an app is built. The app itself never downloads anything.
 */
export interface ModelSpec {
  id: string;
  file: string;
  url: string;
  sha256: string;
  bytes: number;
  /** What it is and where it comes from, for people reading settings or errors. */
  about: string;
}

export const MODELS = {
  speaker: {
    id: "speaker",
    file: "wespeaker_en_voxceleb_CAM++.onnx",
    url: "https://github.com/k2-fsa/sherpa-onnx/releases/download/speaker-recongition-models/wespeaker_en_voxceleb_CAM%2B%2B.onnx",
    sha256: "00eddc01af58afef93d870df1138e41711619b4b7c1c505b48106ee003daa833",
    bytes: 29281675,
    about: "WeSpeaker CAM++ speaker embedding (VoxCeleb, CC BY 4.0), ONNX export from the sherpa-onnx project",
  },
  faces: {
    id: "faces",
    file: "ultraface-RFB-320.onnx",
    url: "https://huggingface.co/onnxmodelzoo/version-RFB-320/resolve/main/version-RFB-320.onnx",
    sha256: "34cd7e60aeff28744c657de7a3dc64e872d506741de66987f3426f2b79f88017",
    bytes: 1270727,
    about: "Ultra-Light-Fast-Generic-Face-Detector-1MB, RFB-320 (MIT), from the ONNX model zoo",
  },
  people: {
    id: "people",
    file: "ssd_mobilenet_v1_12.onnx",
    url: "https://huggingface.co/onnxmodelzoo/ssd_mobilenet_v1_12/resolve/main/ssd_mobilenet_v1_12.onnx",
    sha256: "b8fba5e404077d4048d27fcd1667e85e27e192eb9bf51e696c46a3acd7d21058",
    bytes: 29461455,
    about: "SSD MobileNet v1 object detector trained on COCO (Apache 2.0), from the ONNX model zoo; only its person class is used",
  },
  subjectMask: {
    id: "subjectMask",
    file: "u2netp.onnx",
    url: "https://github.com/danielgatis/rembg/releases/download/v0.0.0/u2netp.onnx",
    sha256: "309c8469258dda742793dce0ebea8e6dd393174f89934733ecc8b14c76f4ddd8",
    bytes: 4574861,
    about: "U2-Net small (u2netp) salient object segmentation (Apache 2.0), ONNX export from the rembg project",
  },
  personMask: {
    id: "personMask",
    file: "modnet_quantized.onnx",
    url: "https://huggingface.co/Xenova/modnet/resolve/main/onnx/model_quantized.onnx",
    sha256: "92e49898c3e05a6d7a944fc67a8cb87c4aad754ffb6ebd949528c7d1105fee3a",
    bytes: 6632188,
    about: "MODNet portrait matting (Apache 2.0), quantized ONNX export from Xenova/modnet",
  },
  whisperEncoder: {
    id: "whisperEncoder",
    file: "whisper-base-encoder_model_quantized.onnx",
    url: "https://huggingface.co/onnx-community/whisper-base/resolve/main/onnx/encoder_model_quantized.onnx",
    sha256: "5862993336bf33acd23736071aae2b32261d3b1b2f37780194460d4ef974dd46",
    bytes: 23201314,
    about: "OpenAI Whisper base (MIT), quantized ONNX encoder from onnx-community/whisper-base",
  },
  whisperDecoder: {
    id: "whisperDecoder",
    file: "whisper-base-decoder_model_merged_quantized.onnx",
    url: "https://huggingface.co/onnx-community/whisper-base/resolve/main/onnx/decoder_model_merged_quantized.onnx",
    sha256: "fa3ef9902734ce5ae6f9ef2bdb2ba9a6c4b5785b09f4f420ce036573dc9d090b",
    bytes: 53693315,
    about: "OpenAI Whisper base (MIT), quantized ONNX decoder from onnx-community/whisper-base",
  },
  whisperVocab: {
    id: "whisperVocab",
    file: "whisper-base-vocab.json",
    url: "https://huggingface.co/onnx-community/whisper-base/resolve/main/vocab.json",
    sha256: "50d6a919f0a0601d56a04eb583c780d18553aa388254ba3158eb6a00f13e2c1a",
    bytes: 1036584,
    about: "Whisper's token vocabulary",
  },
  whisperAddedTokens: {
    id: "whisperAddedTokens",
    file: "whisper-base-added_tokens.json",
    url: "https://huggingface.co/onnx-community/whisper-base/resolve/main/added_tokens.json",
    sha256: "9715fd2243b6f06a5858b5e32950d2853f73dd5bc201aafcf76f5082a2d8acd1",
    bytes: 34604,
    about: "Whisper's special tokens (languages, tasks, timestamps)",
  },
} satisfies Record<string, ModelSpec>;

export type ModelId = keyof typeof MODELS;
