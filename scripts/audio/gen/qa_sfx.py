"""Listening QA for generated SFX with Qwen2.5-Omni (local, audio in, text out).

Asks the model what it hears in each raw take and whether it matches the
inventory brief. Only our own generated takes are analysed, never the Zero Hour
reference pack. The verdict is advice: the owner decides by ear.

Usage: python qa_sfx.py [event ids...]   (default: every sfx entry with a raw take)
Report: AUDIO_GEN_ROOT/qa-sfx.json
"""
import json, sys, librosa, torch
from transformers import Qwen2_5OmniThinkerForConditionalGeneration, Qwen2_5OmniProcessor
from common import ROOT, inventory, raw_path, targets

MODEL = "Qwen/Qwen2.5-Omni-7B"
SYSTEM = {"role": "system", "content": [{"type": "text", "text":
    "You are Qwen, a virtual human developed by the Qwen Team, Alibaba Group, capable of perceiving "
    "auditory and visual inputs, as well as generating text and speech."}]}

dev = "mps" if torch.backends.mps.is_available() else "cpu"
dtype = torch.bfloat16 if dev == "mps" else torch.float32
model = Qwen2_5OmniThinkerForConditionalGeneration.from_pretrained(MODEL, torch_dtype=dtype).to(dev).eval()
proc = Qwen2_5OmniProcessor.from_pretrained(MODEL)


def ask(wav, question):
    conv = [SYSTEM, {"role": "user", "content": [{"type": "audio", "audio": str(wav)},
                                                  {"type": "text", "text": question}]}]
    text = proc.apply_chat_template(conv, add_generation_prompt=True, tokenize=False)
    audio, _ = librosa.load(str(wav), sr=16000)
    inputs = proc(text=text, audio=[audio], return_tensors="pt", padding=True)
    inputs = inputs.to(dev).to(dtype)
    with torch.no_grad():
        out = model.generate(**inputs, max_new_tokens=80, do_sample=False,
                             eos_token_id=proc.tokenizer.convert_tokens_to_ids("<|im_end|>"))
    text = proc.batch_decode(out[:, inputs["input_ids"].shape[1]:], skip_special_tokens=True)[0]
    # The model sometimes invents a follow-up "Human:" turn; keep only the answer.
    return text.split("Human:")[0].strip()


only = set(sys.argv[1:])
report = {}
for ev, e in inventory().items():
    if e["kind"] != "sfx" or not e.get("prompt") or (only and ev not in only):
        continue
    for t in targets(e):
        wav = raw_path(t)
        if not wav.exists():
            continue
        heard = ask(wav, "Describe in one or two sentences exactly what sound this is. Do not guess music.")
        # Blind on purpose: showing the brief made the model answer MATCH every time.
        verdict = ask(wav, "Is this recording steady and clean, with no clicks, gaps, music, speech or sudden "
                           "volume swells? Answer YES or NO, then one short reason.")
        report[t] = {"event": ev, "brief": e["prompt"], "heard": heard, "verdict": verdict}
        print(t, "\n  heard:", heard, "\n  verdict:", verdict, flush=True)

(ROOT / "qa-sfx.json").write_text(json.dumps(report, ensure_ascii=False, indent=1))
