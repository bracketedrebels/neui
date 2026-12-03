import base64
import ctypes as C
import json
import os
import statistics
import sys
import time
from PIL import Image
from pathlib import Path
os.environ['EGL_PLATFORM'] = 'surfaceless'
# Isolated process; EGL tears down state on exit after one driver session.
tr = json.loads(Path(sys.argv[1]).read_text())
I, U, F, P, B, S, L = (C.c_int, C.c_uint, C.c_float, C.c_void_p, C.c_ubyte, C.c_char_p, C.c_ssize_t)
E, G = (C.CDLL('libEGL.so.1'), C.CDLL('libGLESv2.so.2'))

def fn(lib, name, restype, *types):
    f = getattr(lib, name)
    f.restype = restype
    f.argtypes = types
    return f
ints = lambda *v: (I * len(v))(*v)

def egl(name, r, *args):
    return fn(E, 'egl' + name, r, *args)

def gl(name, r, *args):
    return fn(G, 'gl' + name, r, *args)
# Pbuffer with 8-bit RGBA and a GLES3 context. This process requests Mesa's
# surfaceless platform in run.py and never opens a display or browser.
display = egl('GetDisplay', P, P)(None)
if not egl('Initialize', U, P, P, P)(display, None, None):
    raise RuntimeError('Cannot initialize surfaceless EGL')
if not egl('BindAPI', U, U)(0x30A0):  # EGL_OPENGL_ES_API
    raise RuntimeError('Cannot bind the GLES API')
config = P()
count = I()
attributes = ints(
    0x3033, 1,      # SURFACE_TYPE = PBUFFER_BIT
    0x3040, 0x40,   # RENDERABLE_TYPE = OPENGL_ES3_BIT
    0x3024, 8, 0x3023, 8, 0x3022, 8, 0x3021, 8,  # RGBA
    0x3038,         # NONE
)
if not egl('ChooseConfig', U, P, P, P, I, P)(display, attributes, C.byref(config), 1, C.byref(count)) or not count.value:
    raise RuntimeError('No suitable GLES3 pbuffer configuration')
ctx = egl('CreateContext', P, P, P, P, P)(display, config, None, ints(0x3098, 3, 0x3038))
W, H = 364, 236
surf = egl('CreatePbufferSurface', P, P, P, P)(display, config, ints(0x3057, W, 0x3056, H, 0x3038))
if not egl('MakeCurrent', U, P, P, P, P)(display, surf, surf, ctx):
    raise RuntimeError('Cannot make the GLES3 pbuffer current')
get_string = gl('GetString', S, U)
print(get_string(0x1F01).decode(), get_string(0x1F02).decode(), flush=True)

signature = {
    'uniform4f': (I, F, F, F, F),
    'attachShader': (U, U),
    'deleteShader': (U,),
    'compileShader': (U,),
    'linkProgram': (U,),
    'bindVertexArray': (U,),
    'bindBuffer': (U, U),
    'enableVertexAttribArray': (U,),
    'vertexAttribPointer': (U, I, U, B, I, P),
    'vertexAttribDivisor': (U, U),
    'activeTexture': (U,),
    'bindTexture': (U, U),
    'texStorage3D': (U, I, U, I, I, I),
    'texSubImage3D': (U, I, I, I, I, I, I, I, U, U, P),
    'texParameteri': (U, U, I),
    'bindRenderbuffer': (U, U),
    'renderbufferStorage': (U, U, I, I),
    'texImage2D': (U, I, I, I, I, I, U, U, P),
    'bindFramebuffer': (U, U),
    'framebufferTexture2D': (U, U, U, U, I),
    'framebufferRenderbuffer': (U, U, U, U),
    'viewport': (I, I, I, I),
    'useProgram': (U,),
    'uniform2f': (I, F, F),
    'uniform1f': (I, F),
    'uniform1i': (I, I),
    'drawArraysInstanced': (U, I, I, I),
    'drawArrays': (U, I, I),
    'disable': (U,),
    'enable': (U,),
    'depthFunc': (U,),
    'clearDepth': (F,),
    'clearColor': (F, F, F, F),
    'clear': (U,),
    'scissor': (I, I, I, I),
    'blendEquation': (U,),
    'blendFunc': (U, U),
    'blitFramebuffer': (I, I, I, I, I, I, I, I, U, U),
    'colorMask': (B, B, B, B),
    'drawBuffers': (I, P),
    'uniform2i': (I, I, I),
    'uniform4i': (I, I, I, I, I),
}
FNS = {k: gl('ClearDepthf' if k == 'clearDepth' else k[0].upper() + k[1:], None, *v) for k, v in signature.items()}
object_types = ['VertexArray', 'Buffer', 'Texture', 'Framebuffer', 'Renderbuffer']
allocs = {'create' + name: gl('Gen' + name + 's', None, I, P) for name in object_types}
shader = gl('CreateShader', U, U)
program = gl('CreateProgram', U)
location = gl('GetUniformLocation', I, U, S)
shsrc = gl('ShaderSource', None, U, I, P, P)
buf = gl('BufferData', None, U, L, P, U)
uni = gl('Uniform3fv', None, I, I, P)
fbCheck = gl('CheckFramebufferStatus', U, U)
iv = [gl('Get' + n + 'iv', None, U, U, P) for n in ('Shader', 'Program')]
logs = [gl('Get' + n + 'InfoLog', None, U, I, P, P) for n in ('Shader', 'Program')]
finish = gl('Finish', None)
error = gl('GetError', U)
pixels = gl('ReadPixels', None, I, I, I, I, U, U, P)
handles = {}

# During warmup, commands (including lazy shader creation/linking) execute in
# their original order. Measurement frames resolve their argument buffers
# outside the timer and replay just the driver calls. WebGL null location is -1.
def compile_calls(commands, immediate=False):
    calls = []
    for name, num, *raw in commands:
        args = []
        for a in raw:
            if isinstance(a, dict):
                if 'r' in a:
                    a = handles[a['r']]
                else:
                    a = base64.b64decode(a['f'])
                    a = C.create_string_buffer(a, len(a))
            args.append(a)
        if name in allocs:
            value = U()
            allocs[name](1, C.byref(value))
            handles[num] = value.value
            continue
        if name == 'createShader':
            handles[num] = shader(*args)
            continue
        if name == 'createProgram':
            handles[num] = program()
            continue
        if name == 'getUniformLocation':
            handles[num] = location(args[0], args[1].encode())
            continue
        if name == 'shaderSource':
            a = S(args[1].encode())
            shsrc(args[0], 1, C.byref(a), None)
            continue
        if name in ('getShaderParameter', 'getProgramParameter'):
            j = int(name == 'getProgramParameter')
            out = I()
            iv[j](*args, C.byref(out))
            if not out.value:
                msg = C.create_string_buffer(8000)
                logs[j](args[0], 8000, None, msg)
                raise ValueError(msg.value.decode())
            continue
        if name == 'checkFramebufferStatus':
            if immediate:
                check_fbo(*args)
            else:
                calls.append((check_fbo, args))
            continue
        if name == 'uniform4fv':
            f = gl('Uniform4fv', None, I, I, P)
            args = [args[0], len(args[1]) // 4, (F * len(args[1]))(*args[1])]
        elif name == 'uniform3fv':
            f = uni
            args = [args[0], 1, (F * 3)(*args[1])]
        elif name == 'bufferData':
            f = buf
            args = [args[0], C.sizeof(args[1]), args[1], args[2]]
        else:
            f = FNS[name]
        if name.startswith('bind') or name == 'useProgram':
            args = [0 if a is None else a for a in args]
        if immediate:
            f(*args)
        else:
            calls.append((f, args))
    return calls

def check_fbo(target):
    status = fbCheck(target)
    if status != 0x8CD5:
        raise RuntimeError(f'Framebuffer incomplete: {status:#x}')

def replay(calls):
    for f, args in calls:
        f(*args)

def read():
    data = (B * (W * H * 4))()
    pixels(0, 0, W, H, 6408, 5121, data)
    return Image.frombytes('RGBA', (W, H), bytes(data)).transpose(Image.Transpose.FLIP_TOP_BOTTOM)
compile_calls(tr.pop('setup'), immediate=True)

def no_error(label):
    e = error()
    if e:
        raise RuntimeError('%s GL error %04x' % (label, e))
no_error('setup')
samples = []
for i, (name, commands) in enumerate(tr.items()):
    warm = i < len(tr) // 2
    if warm:
        compile_calls(commands, immediate=True)
        finish()
        no_error(name)
        continue
    seq = compile_calls(commands)
    start = time.perf_counter_ns()
    replay(seq)
    finish()
    elapsed = (time.perf_counter_ns() - start) / 1000000.0
    no_error(name)
    samples.append(elapsed)
    if i in (len(tr) // 2, len(tr) * 5 // 8, len(tr) * 3 // 4):
        read().save(sys.argv[2] + f'-{i}.png')
Path(sys.argv[2] + '.json').write_text(json.dumps(samples))
print(f'{len(samples)} warm frames; median {statistics.median(samples):.2f} ms')
