// The mouse stirs the mist like a fluid: it pushes the air, the air curls, and the two
// finished textures are carried along before they settle back into place.
// A small grid holds the motion and WebGL only redraws the textures through it. Once the
// air is still the drawing matches the layers beneath it, so it leaves and the loop ends.
const across = 120, reach = 7, fastest = 85, farthest = 15;
const vertex = `#version 300 es
out vec2 at;
void main() {
  vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.;
  at = vec2(corner.x, 1. - corner.y);
  gl_Position = vec4(corner * 2. - 1., 0, 1);
}`;
const fragment = `#version 300 es
precision highp float;
uniform sampler2D field, sky, veil;
uniform vec4 skyMap, veilMap;
uniform vec2 strength;
in vec2 at;
out vec4 color;
void main() {
  vec2 pull = texture(field, at).xy;
  vec4 far = texture(sky, (at - pull) * skyMap.xy + skyMap.zw) * strength.x;
  vec4 near = texture(veil, (at - pull * 1.6) * veilMap.xy + veilMap.zw) * strength.y;
  color = near + far * (1. - near.a);
}`;

export function stirring(sources) {
  let canvas, gl, places, broken = false, layer = null, frame = null, before = 0, still = 0;
  let rows, u, v, dx, dy, next, pressure, spread, packed;
  let aim = null, hand = null;

  function start() {
    canvas = document.createElement('canvas');
    canvas.className = 'stir';
    canvas.addEventListener('webglcontextlost', () => { broken = true; stop(); });
    gl = canvas.getContext('webgl2', { antialias: false, powerPreference: 'low-power' });
    if (!gl) throw Error('No WebGL');
    const program = gl.createProgram();
    for (const [kind, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
      const shader = gl.createShader(kind);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error('No mist program');
    gl.useProgram(program);
    places = Object.fromEntries(['field', 'sky', 'veil', 'skyMap', 'veilMap', 'strength']
      .map(name => [name, gl.getUniformLocation(program, name)]));
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    [null, ...sources].forEach((source, unit) => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      for (const side of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, side, gl.CLAMP_TO_EDGE);
      for (const size of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, size, gl.LINEAR);
      if (source) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
      gl.uniform1i(places[['field', 'sky', 'veil'][unit]], unit);
    });
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.activeTexture(gl.TEXTURE0);
  }
  function enter(target) {
    stop();
    if (!canvas) start();
    const { width, height } = target.getBoundingClientRect();
    canvas.width = Math.min(1100, Math.round(width));
    canvas.height = Math.round(canvas.width * height / width);
    gl.viewport(0, 0, canvas.width, canvas.height);
    rows = Math.max(8, Math.round(across * height / width));
    [u, v, dx, dy, pressure, spread] = Array.from({ length: 6 }, () => new Float32Array(across * rows));
    next = [u, v, dx, dy].map(values => new Float32Array(values.length));
    packed = new Float32Array(across * rows * 4);
    target.querySelector('.grain').before(canvas);
    layer = target;
    hand = null;
    still = 0;
  }
  // Air near the segment travelled since the last frame takes the speed of the hand.
  function push(dt) {
    const from = hand ?? aim, ease = 1 - Math.exp(-dt * 16);
    hand = [from[0] + (aim[0] - from[0]) * ease, from[1] + (aim[1] - from[1]) * ease];
    const sx = hand[0] - from[0], sy = hand[1] - from[1], length = Math.hypot(sx, sy), speed = length / dt;
    if (speed < .5) return;
    const pace = Math.min(speed, fastest) / length, grip = Math.min(1, speed / 12);
    const top = Math.max(1, Math.floor(Math.min(from[1], hand[1]) - reach * 2));
    const bottom = Math.min(rows - 2, Math.ceil(Math.max(from[1], hand[1]) + reach * 2));
    for (let y = top; y <= bottom; y++) for (let x = 1; x < across - 1; x++) {
      const t = Math.max(0, Math.min(1, ((x - from[0]) * sx + (y - from[1]) * sy) / (length * length)));
      const away = (x - from[0] - sx * t) ** 2 + (y - from[1] - sy * t) ** 2;
      const hold = grip * Math.exp(-away / (reach * reach)), i = y * across + x;
      if (hold < .01) continue;
      u[i] += (sx * pace - u[i]) * hold;
      v[i] += (sy * pace - v[i]) * hold;
    }
  }
  // Removing the divergence turns a straight push into a pair of curls.
  function curl() {
    for (let y = 1; y < rows - 1; y++) for (let i = y * across + 1; i < (y + 1) * across - 1; i++) {
      spread[i] = (u[i + 1] - u[i - 1] + v[i + across] - v[i - across]) / 2;
    }
    for (let pass = 0; pass < 16; pass++) {
      for (let y = 1; y < rows - 1; y++) for (let i = y * across + 1; i < (y + 1) * across - 1; i++) {
        pressure[i] = (pressure[i - 1] + pressure[i + 1] + pressure[i - across] + pressure[i + across] - spread[i]) / 4;
      }
    }
    for (let y = 1; y < rows - 1; y++) for (let i = y * across + 1; i < (y + 1) * across - 1; i++) {
      u[i] -= (pressure[i + 1] - pressure[i - 1]) / 2;
      v[i] -= (pressure[i + across] - pressure[i - across]) / 2;
    }
  }
  // The moving air carries its own speed and the displacement already given to the mist.
  function carry(dt) {
    const fields = [u, v, dx, dy], calm = Math.exp(-dt / .9), settle = Math.exp(-dt / 1.2);
    let most = 0;
    for (let y = 1; y < rows - 1; y++) for (let x = 1; x < across - 1; x++) {
      const i = y * across + x;
      const px = Math.max(0, Math.min(across - 1.001, x - u[i] * dt)), py = Math.max(0, Math.min(rows - 1.001, y - v[i] * dt));
      const cx = px | 0, cy = py | 0, fx = px - cx, fy = py - cy, j = cy * across + cx;
      for (let k = 0; k < 4; k++) {
        const f = fields[k];
        next[k][i] = (f[j] * (1 - fx) + f[j + 1] * fx) * (1 - fy) + (f[j + across] * (1 - fx) + f[j + across + 1] * fx) * fy;
      }
      next[2][i] = next[2][i] * settle + u[i] * dt;
      next[3][i] = next[3][i] * settle + v[i] * dt;
      next[0][i] *= calm;
      next[1][i] *= calm;
      const shift = Math.hypot(next[2][i], next[3][i]), edge = Math.min(1, Math.min(x, y, across - 1 - x, rows - 1 - y) / 14);
      const soft = edge * edge * (3 - 2 * edge) / (1 + shift / farthest);
      packed[i * 4] = next[2][i] * soft / across;
      packed[i * 4 + 1] = next[3][i] * soft / rows;
      most = Math.max(most, shift, Math.hypot(next[0][i], next[1][i]) / 4);
    }
    [[u, v, dx, dy], next] = [next, fields];
    return most;
  }
  // Follow the slow drift of each layer exactly, so that still air changes nothing.
  function place(name, box) {
    const element = layer.querySelector('.' + name), style = getComputedStyle(element);
    const { a, d, e, f } = new DOMMatrixReadOnly(style.transform);
    const [ox, oy] = style.transformOrigin.split(' ').map(parseFloat);
    const [tx = 0, ty = 0] = style.translate === 'none' ? [] : style.translate.split(' ').map(parseFloat);
    const { offsetWidth: w, offsetHeight: h, offsetLeft: left, offsetTop: top } = element;
    gl.uniform4f(places[name + 'Map'], box.width / (a * w), box.height / (d * h),
      (ox - (left + tx + ox + e) / a) / w, (oy - (top + ty + oy + f) / d) / h);
    return Number(style.opacity);
  }
  function draw(now) {
    frame = null;
    const dt = Math.min(1 / 30, Math.max(1 / 240, (now - before) / 1000));
    before = now;
    push(dt);
    curl();
    // The first frames only learn where the hand is, so wait for a lasting calm.
    still = carry(dt) < .04 ? still + 1 : 0;
    if (still > 20) { stop(); return; }
    const box = layer.getBoundingClientRect();
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, across, rows, 0, gl.RGBA, gl.FLOAT, packed);
    gl.uniform2f(places.strength, place('sky', box), place('veil', box));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    frame = requestAnimationFrame(draw);
  }
  function stop() {
    if (frame !== null) cancelAnimationFrame(frame);
    frame = layer = null;
    canvas?.remove();
  }
  function move(target, x, y) {
    if (broken) return;
    try {
      if (target !== layer) enter(target);
      const box = target.getBoundingClientRect();
      aim = [(x - box.left) / box.width * across, (y - box.top) / box.height * rows];
      if (frame === null) { before = performance.now(); frame = requestAnimationFrame(draw); }
    } catch {
      // Without WebGL the two layers keep their simple drift.
      broken = true;
      stop();
    }
  }
  return { move, stop, get layer() { return layer; } };
}
