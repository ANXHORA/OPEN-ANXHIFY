import os

root = r'F:\ACCIO\anxhify-web\app'

p = os.path.join(root, 'src', 'playback', 'automix', 'analysis', 'models.ts')
s = open(p, encoding='utf-8').read()
a1 = "const BEAT_MODEL_URL = '/models/beat_this_final0_q8.onnx';"
b1 = "const BEAT_MODEL_URL = `${import.meta.env.BASE_URL}models/beat_this_final0_q8.onnx`;"
a2 = "session('/models/vocals_umxhq_int8.onnx')"
b2 = "session(`${import.meta.env.BASE_URL}models/vocals_umxhq_int8.onnx`)"
print('beat hits', s.count(a1), 'vocal hits', s.count(a2))
s = s.replace(a1, b1).replace(a2, b2)
open(p, 'w', encoding='utf-8', newline='\n').write(s)

p = os.path.join(root, 'public', 'manifest.webmanifest')
s = open(p, encoding='utf-8').read()
s = s.replace('"start_url": "/"', '"start_url": "./"').replace('"/icons/', '"icons/')
open(p, 'w', encoding='utf-8', newline='\n').write(s)
print('models + manifest done')
