// HDR scene target, a light dual-filter bloom, and one final screen pass
// (bloom mix, speed lines, flash, vignette). The scene's alpha channel marks
// the player, so glow never washes them out.
import * as THREE from 'three';

const VERT = 'varying vec2 vUv; void main(){ vUv = position.xy*0.5+0.5; gl_Position = vec4(position.xy,0.0,1.0); }';

const DOWN = `
uniform sampler2D tSrc; uniform vec2 uTexel; uniform float uThresh;
varying vec2 vUv;
vec3 tap(vec2 o){
  vec4 c = texture2D(tSrc, vUv + o*uTexel);
  if (uThresh > 0.0) {
    float m = max(c.r, max(c.g, c.b));
    c.rgb *= max(0.0, m - uThresh) / max(m, 0.001) * c.a;
  }
  return min(c.rgb, vec3(6.0));
}
void main(){
  gl_FragColor = vec4((tap(vec2(-1,-1))+tap(vec2(1,-1))+tap(vec2(-1,1))+tap(vec2(1,1)))*0.25, 1.0);
}`;

const UP = `
uniform sampler2D tSrc; uniform vec2 uTexel; uniform float uGain;
varying vec2 vUv;
void main(){
  vec3 c = texture2D(tSrc, vUv+vec2(-1,-1)*uTexel).rgb + texture2D(tSrc, vUv+vec2(1,-1)*uTexel).rgb
         + texture2D(tSrc, vUv+vec2(-1,1)*uTexel).rgb + texture2D(tSrc, vUv+vec2(1,1)*uTexel).rgb;
  gl_FragColor = vec4(c*0.25*uGain, 1.0);
}`;

const FINAL = `
uniform sampler2D tScene, tBloom; uniform float uBloom, uSpeed, uTime, uFlash, uAspect;
uniform vec3 uFlashColor; uniform vec2 uVanish;
varying vec2 vUv;
float h(float n){ return fract(sin(n*91.345)*47453.5453); }
void main(){
  vec4 s = texture2D(tScene, vUv);
  vec3 c = s.rgb + texture2D(tBloom, vUv).rgb * uBloom * mix(0.08, 1.0, clamp(s.a,0.0,1.0));
  vec2 d = (vUv - uVanish) * vec2(uAspect, 1.0);
  float r = length(d);
  if (uSpeed > 0.01) {
    float a = atan(d.y, d.x) / 6.28318 + 0.5;
    float cell = floor(a*150.0);
    float across = 1.0 - abs(fract(a*150.0)-0.5)*2.0;
    float run = fract(r*(0.7+h(cell)) - uTime*(1.6+h(cell+7.0)*1.8) + h(cell+3.0));
    float streak = step(0.55, h(cell+11.0)) * smoothstep(0.55, 1.0, run) * across;
    c += streak * smoothstep(0.42, 0.95, r) * uSpeed * 0.75 * s.a;
  }
  vec2 q = vUv - 0.5;
  c *= 1.0 - dot(q,q)*0.38;
  c = mix(c, uFlashColor, clamp(uFlash,0.0,1.0) * (0.55 + 0.45*smoothstep(0.1,0.8,r)) * mix(0.45, 1.0, clamp(s.a,0.0,1.0)));
  c = clamp(c, 0.0, 1.0);
  vec3 lo = c*12.92, hi = 1.055*pow(c, vec3(0.41666)) - 0.055;
  c = mix(lo, hi, step(vec3(0.0031308), c));
  c += (h(dot(gl_FragCoord.xy, vec2(0.0671,0.00583))) - 0.5) / 255.0;
  gl_FragColor = vec4(c, 1.0);
}`;

export class Post {
  constructor(renderer) {
    this.renderer = renderer;
    const rt = (depth, samples) => new THREE.WebGLRenderTarget(4, 4, {
      type: THREE.HalfFloatType, depthBuffer: depth, samples, stencilBuffer: false,
    });
    this.sceneRT = rt(true, 4);
    this.mips = [rt(false, 0), rt(false, 0), rt(false, 0), rt(false, 0), rt(false, 0)];
    const tri = new THREE.BufferGeometry();
    tri.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    const mat = (frag, uniforms, extra) => new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: frag, uniforms, depthTest: false, depthWrite: false, ...extra,
    });
    this.down = mat(DOWN, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() }, uThresh: { value: 0 } });
    this.up = mat(UP, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() }, uGain: { value: 1 } },
      { blending: THREE.AdditiveBlending, transparent: true });
    this.final = mat(FINAL, {
      tScene: { value: this.sceneRT.texture }, tBloom: { value: this.mips[0].texture },
      uBloom: { value: 0.55 }, uSpeed: { value: 0 }, uTime: { value: 0 }, uFlash: { value: 0 },
      uFlashColor: { value: new THREE.Color(1, 1, 1) }, uVanish: { value: new THREE.Vector2(0.5, 0.6) },
      uAspect: { value: 1.6 },
    });
    this.quad = new THREE.Mesh(tri, this.final);
    this.quad.frustumCulled = false;
    this.scene = new THREE.Scene();
    this.scene.add(this.quad);
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  }

  setSize(w, h) {
    this.sceneRT.setSize(w, h);
    this.mips.forEach((m, i) => m.setSize(Math.max(2, w >> (i + 1)), Math.max(2, h >> (i + 1))));
    this.final.uniforms.uAspect.value = w / h;
  }

  pass(mat, target) {
    this.quad.material = mat;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.scene, this.camera);
  }

  render(scene, camera) {
    const r = this.renderer;
    r.setRenderTarget(this.sceneRT);
    r.clear();
    r.render(scene, camera);

    r.autoClear = false;
    let src = this.sceneRT;
    for (let i = 0; i < this.mips.length; i++) {
      this.down.uniforms.tSrc.value = src.texture;
      this.down.uniforms.uTexel.value.set(1 / src.width, 1 / src.height);
      this.down.uniforms.uThresh.value = i === 0 ? 1.0 : 0;
      this.pass(this.down, this.mips[i]);
      src = this.mips[i];
    }
    for (let i = this.mips.length - 1; i > 0; i--) {
      const s = this.mips[i];
      this.up.uniforms.tSrc.value = s.texture;
      this.up.uniforms.uTexel.value.set(1 / s.width, 1 / s.height);
      this.up.uniforms.uGain.value = 0.85;
      this.pass(this.up, this.mips[i - 1]);
    }
    this.pass(this.final, null);
    r.autoClear = true;
  }
}
