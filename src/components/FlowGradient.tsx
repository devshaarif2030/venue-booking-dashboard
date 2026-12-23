"use client";

import { useEffect, useRef } from "react";

const VERTEX = `attribute vec2 p; void main(){ gl_Position = vec4(p, 0.0, 1.0); }`;

/** Slow folds of colour with a little film grain. The pointer pushes the folds around. */
const FRAGMENT = `
precision mediump float;
uniform vec2 size; uniform float time; uniform vec2 mouse;
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
void main(){
  vec2 uv = gl_FragCoord.xy / size;
  vec2 q = vec2(uv.x * size.x / size.y, uv.y);
  float t = time * 0.16;
  q += (mouse - 0.5) * 0.22 * (1.0 - distance(uv, mouse));
  for (float i = 1.0; i < 4.0; i++) {
    q.x += 0.42 / i * sin(i * 1.7 * q.y + t * 1.3 + i * 0.9);
    q.y += 0.36 / i * cos(i * 1.5 * q.x + t + i * 1.7);
  }
  float fold = 0.5 + 0.5 * sin(q.x * 1.6 + q.y * 1.2);
  float h = clamp(uv.y * 0.72 + fold * 0.42 - 0.08, 0.0, 1.0);
  vec3 navy = vec3(0.03, 0.06, 0.30);
  vec3 blue = vec3(0.07, 0.33, 0.82);
  vec3 sky  = vec3(0.45, 0.70, 0.88);
  vec3 sand = vec3(0.98, 0.84, 0.60);
  vec3 ember= vec3(0.90, 0.42, 0.20);
  vec3 c = mix(navy, blue, smoothstep(0.02, 0.34, h));
  c = mix(c, sky, smoothstep(0.36, 0.60, h));
  c = mix(c, sand, smoothstep(0.60, 0.76, h));
  c = mix(c, ember, smoothstep(0.78, 0.98, h));
  float crease = smoothstep(0.93, 1.0, fold) * smoothstep(0.3, 0.8, uv.y);
  c += crease * 0.16;
  c *= 1.0 - 0.38 * smoothstep(0.62, 0.0, uv.y);
  c += (hash(gl_FragCoord.xy + fract(time) * 60.0) - 0.5) * 0.09;
  gl_FragColor = vec4(c, 1.0);
}`;

export default function FlowGradient({ className = "" }: { className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const gl = canvas?.getContext("webgl", { antialias: false, alpha: false, powerPreference: "low-power" });
    // The CSS gradient behind the canvas stays visible when WebGL is missing.
    if (!canvas || !gl) return;

    const program = gl.createProgram()!;
    for (const [kind, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
      const shader = gl.createShader(kind)!;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return;
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const position = gl.getAttribLocation(program, "p");
    gl.enableVertexAttribArray(position);
    gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
    const uSize = gl.getUniformLocation(program, "size");
    const uTime = gl.getUniformLocation(program, "time");
    const uMouse = gl.getUniformLocation(program, "mouse");

    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const mouse = { x: 0.5, y: 0.5, tx: 0.5, ty: 0.5 };
    let frame = 0;
    let visible = false;
    let last = 0;

    // 30 frames a second is enough for folds this slow, and it halves the work on phones.
    const draw = (ms: number) => {
      if (ms - last < 30 && !still) { frame = requestAnimationFrame(draw); return; }
      last = ms;
      mouse.x += (mouse.tx - mouse.x) * 0.05;
      mouse.y += (mouse.ty - mouse.y) * 0.05;
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform2f(uSize, canvas.width, canvas.height);
      gl.uniform1f(uTime, still ? 8 : 8 + ms / 1000);
      gl.uniform2f(uMouse, mouse.x, mouse.y);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      canvas.dataset.ready = "true";
      if (visible && !still) frame = requestAnimationFrame(draw);
    };
    const start = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(draw); };

    const resize = new ResizeObserver(() => {
      canvas.width = Math.max(1, Math.round(canvas.clientWidth * 0.75));
      canvas.height = Math.max(1, Math.round(canvas.clientHeight * 0.75));
      start();
    });
    resize.observe(canvas);
    const seen = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; if (visible) start(); else cancelAnimationFrame(frame); });
    seen.observe(canvas);
    const host = canvas.parentElement!;
    const move = (e: PointerEvent) => {
      const box = canvas.getBoundingClientRect();
      mouse.tx = (e.clientX - box.left) / box.width;
      mouse.ty = 1 - (e.clientY - box.top) / box.height;
    };
    host.addEventListener("pointermove", move);
    return () => { cancelAnimationFrame(frame); resize.disconnect(); seen.disconnect(); host.removeEventListener("pointermove", move); };
  }, []);

  return <canvas ref={ref} aria-hidden className={`flow ${className}`} />;
}
