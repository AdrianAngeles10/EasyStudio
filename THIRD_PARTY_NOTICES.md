# Third-party notices

This project includes the following software. Both are used under the Apache License 2.0; the full text is in
[`vendor/LICENSE-APACHE-2.0.txt`](vendor/LICENSE-APACHE-2.0.txt).

| What                                                                 | Where                                                               | Copyright  |
| -------------------------------------------------------------------- | ------------------------------------------------------------------- | ---------- |
| [TensorFlow.js](https://github.com/tensorflow/tfjs) 3.21.0           | `vendor/tf.min.js` (the source map link was removed)                | Google LLC |
| [Basic Pitch](https://github.com/spotify/basic-pitch-ts) 1.0.1 model | `vendor/pitch-model.js` (the model files, repackaged as one script) | Spotify AB |

Parts of `src/analysis/humming.js` (turning the model's output into notes) are a rewritten version of the method in Basic Pitch.

Text uses the fonts already on your computer. No fonts are included or loaded from another site.
