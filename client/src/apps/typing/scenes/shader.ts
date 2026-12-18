const vertex = `#version 300 es
layout(location=0) in vec3 position;
layout(location=1) in vec3 pigment;
layout(location=2) in float slot;
layout(location=3) in float light;
uniform vec2 extent;
uniform vec3 accent;
uniform float motion[64];
uniform bool keyboard;
out vec3 color;

void main() {
  float t = slot < 0.0 ? 0.0 : motion[int(max(slot, 0.0))];
  vec3 p = position;
  vec2 screen;
  float depth;
  if (keyboard) {
    // Orthographic view aligned to the SVG legends.
    p.z -= 3.5 * t;
    screen = vec2(p.x - .16 * p.y + 28.0, .052 * p.x + .68 * p.y - .82 * p.z + 18.0);
    depth = -dot(p, vec3(.1312, .82, .68832)) / 180.0;
    color = mix(pigment, accent, t) * light;
  } else {
    p.x += t * max(0.0, extent.x - 25.0);
    screen = vec2(p.x + .18 * p.z, p.y - .65 * p.z);
    depth = -dot(p, vec3(-.18, .65, 1.0)) / 1024.0;
    color = pigment * light;
  }
  gl_Position = vec4((screen / extent * 2.0 - 1.0) * vec2(1.0, -1.0), depth, 1.0);
}`

const fragment = `#version 300 es
precision mediump float;
in vec3 color;
out vec4 pixel;
void main() { pixel = vec4(color, 1.0); }`

export function createProgram(gl: WebGL2RenderingContext) {
  const program = gl.createProgram()
  if (!program) return null
  for (const source of [vertex, fragment]) {
    const shader = gl.createShader(source === vertex ? gl.VERTEX_SHADER : gl.FRAGMENT_SHADER)
    if (!shader) {
      gl.deleteProgram(program)
      return null
    }
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    gl.attachShader(program, shader)
    gl.deleteShader(shader)
  }
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program)
    return null
  }
  gl.useProgram(program)
  return program
}
