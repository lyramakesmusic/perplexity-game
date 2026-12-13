# Perplexed

[Play Perplexed](https://lyramakesmusic.github.io/perplexity-game/)

Write a sentence that surprises Qwen. The browser runs both the language model and the classifier locally. Your attempts stay in browser storage unless you share them.

The first visit downloads the [quantized scorer](https://huggingface.co/lyraaaa/perplexity-game) (620 MiB), tokenizer and runtime. Use a modern browser with WebGPU or WebAssembly. Browser storage limits and eviction can require a fresh download. On Pages, let the first load finish before going offline.

Run `python build.py` to regenerate the self-contained game interface from `src/`. Serve this directory with `python -m http.server 8000 --bind 127.0.0.1` and open http://127.0.0.1:8000/. The optional sw.js caches the shell and runtime on HTTPS or localhost. Opening a downloaded HTML file directly requires online access and browser support for cross-origin downloads.

Based on Qwen/Qwen3.5-0.8B-Base, modified for browser inference. See MODEL-LICENSE. Runtime dependencies are ONNX Runtime Web and Transformers.js via jsDelivr.
