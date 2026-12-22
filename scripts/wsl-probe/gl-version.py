"""Which OpenGL or OpenGL ES version does a Mesa driver offer, with no window?

    GALLIUM_DRIVER=d3d12 python3 -I scripts/wsl-probe/gl-version.py gl|gles [EXTENSION]...

Opens EGL's surfaceless platform through the distribution's libEGL, asks for
a context of the newest version first (core OpenGL 4.6 down to 3.3 for gl,
OpenGL ES 3.2 down to 3.0 for gles), keeps the first one created, and prints
the renderer and version strings, then whether each EXTENSION named on the
command line is present, such as GL_ARB_compute_shader. Under WSL,
GALLIUM_DRIVER=d3d12 asks Mesa for its Direct3D 12 driver, which runs on the
GPU; without it, Mesa picks its software renderer, llvmpipe. A refused
version shows as error 0x3009, EGL_BAD_MATCH. Needs nothing beyond the
distribution's libraries: on Ubuntu, libegl1, libgl1 and libgles2, with
Mesa's libegl-mesa0 behind them.
"""
import ctypes
import sys

api = sys.argv[1] if len(sys.argv) > 1 else "gl"
wanted_extensions = sys.argv[2:]
if api not in ("gl", "gles"):
    sys.exit("usage: gl-version.py gl|gles [EXTENSION]...")

EGL_NONE = 0x3038
EGL_VENDOR = 0x3053
EGL_PLATFORM_SURFACELESS_MESA = 0x31DD
EGL_OPENGL_API = 0x30A2
EGL_OPENGL_ES_API = 0x30A0
EGL_RENDERABLE_TYPE = 0x3040
EGL_OPENGL_BIT = 0x0008
EGL_OPENGL_ES3_BIT = 0x0040
EGL_CONTEXT_MAJOR_VERSION = 0x3098
EGL_CONTEXT_MINOR_VERSION = 0x30FB
EGL_CONTEXT_OPENGL_PROFILE_MASK = 0x30FD
EGL_CONTEXT_OPENGL_CORE_PROFILE_BIT = 0x1
GL_VENDOR, GL_RENDERER, GL_VERSION, GL_SHADING_LANGUAGE_VERSION = 0x1F00, 0x1F01, 0x1F02, 0x8B8C
GL_EXTENSIONS, GL_NUM_EXTENSIONS = 0x1F03, 0x821D


def attribs(values):
    return (ctypes.c_int * len(values))(*values)


egl = ctypes.CDLL("libEGL.so.1")
egl.eglGetProcAddress.restype = ctypes.c_void_p
egl.eglGetProcAddress.argtypes = [ctypes.c_char_p]
egl.eglInitialize.argtypes = [ctypes.c_void_p, ctypes.POINTER(ctypes.c_int), ctypes.POINTER(ctypes.c_int)]
egl.eglQueryString.restype = ctypes.c_char_p
egl.eglQueryString.argtypes = [ctypes.c_void_p, ctypes.c_int]
egl.eglChooseConfig.argtypes = [ctypes.c_void_p, ctypes.POINTER(ctypes.c_int),
                                ctypes.POINTER(ctypes.c_void_p), ctypes.c_int, ctypes.POINTER(ctypes.c_int)]
egl.eglCreateContext.restype = ctypes.c_void_p
egl.eglCreateContext.argtypes = [ctypes.c_void_p, ctypes.c_void_p, ctypes.c_void_p, ctypes.POINTER(ctypes.c_int)]
egl.eglMakeCurrent.argtypes = [ctypes.c_void_p] * 4
egl.eglGetError.restype = ctypes.c_int

get_platform_display = ctypes.CFUNCTYPE(ctypes.c_void_p, ctypes.c_uint, ctypes.c_void_p, ctypes.c_void_p)(
    egl.eglGetProcAddress(b"eglGetPlatformDisplayEXT"))
display = get_platform_display(EGL_PLATFORM_SURFACELESS_MESA, None, None)
major, minor = ctypes.c_int(), ctypes.c_int()
if not egl.eglInitialize(display, ctypes.byref(major), ctypes.byref(minor)):
    sys.exit("eglInitialize failed: 0x%x" % egl.eglGetError())
print("EGL %d.%d, %s" % (major.value, minor.value, egl.eglQueryString(display, EGL_VENDOR).decode()))

if api == "gl":
    egl.eglBindAPI(EGL_OPENGL_API)
    renderable, versions = EGL_OPENGL_BIT, [(4, 6), (4, 5), (4, 4), (4, 3), (4, 2), (4, 1), (4, 0), (3, 3)]
else:
    egl.eglBindAPI(EGL_OPENGL_ES_API)
    renderable, versions = EGL_OPENGL_ES3_BIT, [(3, 2), (3, 1), (3, 0)]

# The surfaceless platform may offer no config at all when the user cannot
# open a DRM device; EGL_KHR_no_config_context lets a context go without one.
config, count = ctypes.c_void_p(), ctypes.c_int()
if not egl.eglChooseConfig(display, attribs([EGL_RENDERABLE_TYPE, renderable, EGL_NONE]),
                           ctypes.byref(config), 1, ctypes.byref(count)) or count.value == 0:
    config = ctypes.c_void_p(0)

context = None
for want_major, want_minor in versions:
    request = [EGL_CONTEXT_MAJOR_VERSION, want_major, EGL_CONTEXT_MINOR_VERSION, want_minor]
    if api == "gl":
        request += [EGL_CONTEXT_OPENGL_PROFILE_MASK, EGL_CONTEXT_OPENGL_CORE_PROFILE_BIT]
    context = egl.eglCreateContext(display, config, None, attribs(request + [EGL_NONE]))
    if context:
        print("asked for %d.%d: context created" % (want_major, want_minor))
        break
    print("asked for %d.%d: refused, error 0x%x" % (want_major, want_minor, egl.eglGetError()))
if not context:
    sys.exit("no context")
if not egl.eglMakeCurrent(display, None, None, context):
    sys.exit("eglMakeCurrent failed: 0x%x" % egl.eglGetError())

gl = ctypes.CDLL("libGL.so.1" if api == "gl" else "libGLESv2.so.2")
gl.glGetString.restype = ctypes.c_char_p
gl.glGetString.argtypes = [ctypes.c_uint]
for name, enum in [("GL_VENDOR", GL_VENDOR), ("GL_RENDERER", GL_RENDERER), ("GL_VERSION", GL_VERSION),
                   ("GL_SHADING_LANGUAGE_VERSION", GL_SHADING_LANGUAGE_VERSION)]:
    value = gl.glGetString(enum)
    print("%s: %s" % (name, value.decode() if value else None))

if wanted_extensions:
    gl.glGetIntegerv.argtypes = [ctypes.c_uint, ctypes.POINTER(ctypes.c_int)]
    gl.glGetStringi.restype = ctypes.c_char_p
    gl.glGetStringi.argtypes = [ctypes.c_uint, ctypes.c_uint]
    total = ctypes.c_int()
    gl.glGetIntegerv(GL_NUM_EXTENSIONS, ctypes.byref(total))
    present = {gl.glGetStringi(GL_EXTENSIONS, i).decode() for i in range(total.value)}
    for name in wanted_extensions:
        print("%s %s" % ("yes" if name in present else "no ", name))
