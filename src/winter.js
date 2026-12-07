(() => {
  function add(parent, name, properties) {
    const element = document.createElement('i');
    if (name) element.className = name;
    for (const [key, value] of Object.entries(properties)) element.style.setProperty('--'+key,value);
    parent.append(element);
  }

  function makeCorners() {
    const corners=document.createElement('div');
    corners.className='winter-corners';
    corners.setAttribute('aria-hidden','true');
    for (const side of ['left','right']) {
      const corner=document.createElement('div');
      corner.className='winter-corner winter-corner-'+side;
      add(corner,'winter-drift',{});
      add(corner,'winter-corner-sprig',{x:'-3px',y:'3px',angle:'-34deg'});
      add(corner,'winter-corner-sprig',{x:'11px',y:'-3px',angle:'-16deg'});
      add(corner,'winter-corner-sprig',{x:'22px',y:'-10px',angle:'3deg'});
      add(corner,'winter-cone',{x:'36px',y:'6px',angle:'-24deg'});
      add(corner,'winter-cone',{x:'49px',y:'2px',angle:'15deg'});
      corners.append(corner);
    }
    return corners;
  }

  window.EclipseWinter = {
    mount(container, {flakes=28}={}) {
      const garland=document.createElement('div'),snow=document.createElement('div');
      garland.className='winter-garland';
      snow.className='winter-snow';
      garland.setAttribute('aria-hidden','true');
      snow.setAttribute('aria-hidden','true');
      for (let i=0;i<28;i++) {
        add(garland,'winter-branch',{x:i*100/27+'%',angle:-26+(i*19)%54+'deg',drop:i%4*3+'px'});
      }
      const wire=document.createElement('div');
      wire.className='winter-wire';
      for (let i=0;i<8;i++) add(wire,'',{});
      garland.append(wire);
      for (let i=0;i<38;i++) {
        add(garland,'winter-light',{x:1+i*98/37+'%',drop:15+Math.round(12*Math.abs(Math.sin(i*.68)))+'px'});
      }
      const colors=['#b22848','#245aa6','#a77124'];
      [24,32,20,32,23,33,24].forEach((drop,i)=>{
        add(garland,'winter-ornament',{x:7+i*14.3+'%',drop:drop+'px',ball:colors[i%colors.length]});
      });
      for (let i=0;i<flakes;i++) {
        add(snow,'',{
          x:(i*53+7)%100+'%',size:9+i%5*2+'px',duration:12+(i*13)%17+'s',
          phase:-(i*7)%29+'s',drift:(i%2?-1:1)*(18+i%5*7)+'px',opacity:.23+i%5*.1
        });
      }
      container.prepend(garland,...(flakes>0?[snow]:[]),makeCorners());
    }
  };
})();
