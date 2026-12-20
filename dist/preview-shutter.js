// Real-time grid playback only. The CPU and GPU both sample the same
// prefix sums of the glyph masks on the calibrated 480 x 360 shutter.
const quad = `#version 300 es
uniform vec4 bounds;
void main(){
  vec2 corner=vec2(gl_VertexID & 1, gl_VertexID >> 1);
  gl_Position=vec4(mix(bounds.xy,bounds.zw,corner)*2.-1.,0.,1.);
}`;

// One additive rectangle per glyph. Keep the prefix sums in integer
// texels, so the exposure also covers glyphs entirely outside the frame.
const integrate = `#version 300 es
precision highp float;
precision highp int;
uniform highp usampler2D mask;
uniform vec2 tileSize;
uniform vec4 placement;
uniform vec2 exposure;
out vec4 frag;
void main(){
  vec2 p=(mod(gl_FragCoord.xy,tileSize)-placement.xy)/placement.zw;
  int x=int(floor(p.x));
  int height=textureSize(mask,0).y-1;
  int low=int(floor(p.y+0.5-exposure.x*0.5));
  int a=clamp(low,0,height), b=clamp(low+int(exposure.x),0,height);
  uint sum=texelFetch(mask,ivec2(x,b),0).r-texelFetch(mask,ivec2(x,a),0).r;
  frag=vec4(float(sum)*exposure.y,0.,0.,0.);
}`;

// Apply horizontal scattering before the exposure curve and the two
// visible reel seams. Canvas and GL have opposite vertical origins.
const develop = `#version 300 es
precision highp float;
uniform highp sampler2D density;
uniform vec2 tileSize;
uniform vec4 curve;
uniform vec3 seams;
out vec4 frag;
void main(){
  ivec2 size=textureSize(density,0);
  ivec2 p=ivec2(int(gl_FragCoord.x),size.y-1-int(gl_FragCoord.y));
  vec2 local=mod(gl_FragCoord.xy,tileSize);
  float e=texelFetch(density,p,0).r;
  float spread=curve.x;
  if(spread>0.){
    int radius=int(curve.y);
    int left=p.x-int(local.x);
    int a=max(left,p.x-radius), b=min(left+int(tileSize.x)-1,p.x+radius);
    float sum=0.;
    for(int i=a;i<=b;++i)sum+=texelFetch(density,ivec2(i,p.y),0).r;
    e=mix(e,sum/float(b-a+1),spread);
  }
  if(e>=.86)e=mix(min(1.,e),1.-.14*exp((.86-e)/.14),spread);
  float dark=max(0.,1.-2.*e);
  float alpha=e*(1.+curve.z*(1.-e)*(1.24-e))*(1.-curve.w*dark*dark);
  vec2 loss=1.-smoothstep(vec2(0.),vec2(32.),abs(local.xx*2.-seams.xy));
  float edge=local.y*2./tileSize.y-1.;
  loss*=seams.z*(1.+.55*edge*edge*edge*edge);
  frag=vec4(alpha*(1.-loss.x)*(1.-loss.y));
}`;

function program(gl,fragment){
  const result=gl.createProgram();
  for(const [type,source] of [[gl.VERTEX_SHADER,quad],[gl.FRAGMENT_SHADER,fragment]]){
    const shader=gl.createShader(type);
    gl.shaderSource(shader,source);
    gl.compileShader(shader);
    gl.attachShader(result,shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(result);
  if(!gl.getProgramParameter(result,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(result));
  const uniforms={};
  for(let i=0;i<gl.getProgramParameter(result,gl.ACTIVE_UNIFORMS);i++){
    const {name}=gl.getActiveUniform(result,i);
    uniforms[name]=gl.getUniformLocation(result,name);
  }
  return {program:result,...uniforms};
}

function texture(gl,format,w,h){
  const tex=gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D,tex);
  gl.texStorage2D(gl.TEXTURE_2D,1,format,w,h);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);
  return tex;
}

export class PreviewShutter {
  constructor(width,height){
    this.width=width;
    this.height=height;
    this.masks=new WeakMap();
  }
  initialize(){
    const canvas=document.createElement('canvas');
    canvas.width=this.width;
    canvas.height=this.height;
    const gl=this.gl=canvas.getContext('webgl2',{alpha:true,antialias:false,depth:false,failIfMajorPerformanceCaveat:true});
    if(!gl || !gl.getExtension('EXT_color_buffer_float'))throw Error('No floating-point shutter');
    this.add=program(gl,integrate);
    this.finish=program(gl,develop);
    this.buffer=gl.createFramebuffer();
    gl.blendFunc(gl.ONE,gl.ONE);
    gl.disable(gl.DITHER);
    for(const pass of [this.add,this.finish]){
      gl.useProgram(pass.program);
      gl.uniform2f(pass.tileSize,this.width,this.height);
    }
  }
  resize(cols,rows){
    const gl=this.gl;
    const width=cols*this.width,height=rows*this.height;
    if(this.cols===cols && this.rows===rows)return;
    gl.canvas.width=width;
    gl.canvas.height=height;
    if(gl.drawingBufferWidth!==width || gl.drawingBufferHeight!==height)throw Error('Grid exceeds drawing buffer');
    if(this.density)gl.deleteTexture(this.density);
    this.density=texture(gl,gl.R16F,width,height);
    gl.bindFramebuffer(gl.FRAMEBUFFER,this.buffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,this.density,0);
    if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)throw Error('No shutter framebuffer');
    this.cols=cols;
    this.rows=rows;
  }
  begin(cols=1,rows=1){
    if(this.failed)return false;
    try{
      if(!this.gl)this.initialize();
      if(this.gl.isContextLost())return false;
      this.resize(cols,rows);
    }catch{this.dispose();return false;}
    const gl=this.gl;
    this.tiles=[];
    gl.bindFramebuffer(gl.FRAMEBUFFER,this.buffer);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND);
    gl.useProgram(this.add.program);
    this.tile(0);
    return true;
  }
  tile(index){
    this.index=index;
    this.gl.viewport(index%this.cols*this.width,Math.floor(index/this.cols)*this.height,this.width,this.height);
  }
  expose(curve,seams){
    this.tiles.push({index:this.index,curve,seams});
  }
  smear(sum,w,h,left,top,sx,sy,range,weight,start,begin,end,stop){
    if(start>=end||begin>=stop)return;
    const gl=this.gl;
    let tex=this.masks.get(sum);
    if(!tex){
      tex=texture(gl,gl.R32UI,w,h+1);
      gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,w,h+1,gl.RED_INTEGER,gl.UNSIGNED_INT,sum);
      this.masks.set(sum,tex);
    }else gl.bindTexture(gl.TEXTURE_2D,tex);
    gl.uniform4f(this.add.bounds,start/this.width,begin/this.height,end/this.width,stop/this.height);
    gl.uniform4f(this.add.placement,left,top,sx,sy);
    gl.uniform2f(this.add.exposure,range,weight/255);
    gl.drawArrays(gl.TRIANGLE_STRIP,0,4);
  }
  draw(ctx,width,height){
    const gl=this.gl;
    gl.disable(gl.BLEND);
    gl.bindFramebuffer(gl.FRAMEBUFFER,null);
    gl.useProgram(this.finish.program);
    gl.bindTexture(gl.TEXTURE_2D,this.density);
    gl.uniform4f(this.finish.bounds,0,0,1,1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    for(const {index,curve,seams} of this.tiles){
      gl.viewport(index%this.cols*this.width,(this.rows-1-Math.floor(index/this.cols))*this.height,this.width,this.height);
      gl.uniform4f(this.finish.curve,curve.spread,curve.radius,curve.strength,curve.contrast);
      gl.uniform3f(this.finish.seams,seams?.[0]?.x??-64,seams?.[1]?.x??-64,curve.depth);
      gl.drawArrays(gl.TRIANGLE_STRIP,0,4);
    }
    ctx.drawImage(gl.canvas,0,0,width,height);
  }
  release(sum){
    const texture=this.masks.get(sum);
    if(!texture)return;
    this.gl?.deleteTexture(texture);
    this.masks.delete(sum);
  }
  dispose(){
    this.gl?.getExtension('WEBGL_lose_context')?.loseContext();
    this.gl=null;
    this.failed=true;
  }
}
