import React from 'react';

const dateLabel = day => new Intl.DateTimeFormat('en-IN',{day:'numeric',month:'short',timeZone:'UTC'}).format(new Date(day+'T00:00:00Z'));

export function RegistrationTrend({days}) {
  const maximum=Math.max(1,...days.map(item=>item.count));
  const total=days.reduce((sum,item)=>sum+item.count,0);
  const points=days.map(({count},index)=>[12+index*46,135-116*count/maximum]);
  const line=points.reduce((path,[x,y],index)=>{
    if (!index) return `M ${x} ${y}`;
    const [beforeX,beforeY]=points[index-1];
    const middle=(beforeX+x)/2;
    return path+` C ${middle} ${beforeY} ${middle} ${y} ${x} ${y}`;
  },'');
  const area=line+` L ${points.at(-1)[0]} 140 L ${points[0][0]} 140 Z`;
  return <section className="trend-section" aria-labelledby="trend-title">
    <div className="section-heading"><h2 id="trend-title">Registrations over time</h2><span className="help">Last 14 days · UTC</span></div>
    <figure className="trend-figure">
      <figcaption>{total} {total===1?'registration':'registrations'} in this period</figcaption>
      <svg className="glass-trend" viewBox="0 0 622 145" preserveAspectRatio="none" aria-hidden="true">
        <defs><linearGradient id="registration-glass-fill" x2="0%" y2="100%"><stop stopColor="#ffdfd5" stopOpacity=".56"/><stop offset="1" stopColor="#b1c5ff" stopOpacity=".02"/></linearGradient></defs>
        {[25,63,101,140].map(y=><path key={y} className="glass-trend-grid" d={`M 12 ${y} H 610`} vectorEffect="non-scaling-stroke"/>)}
        <path d={area} fill="url(#registration-glass-fill)"/>
        <path d={line} fill="none" stroke="#fff" strokeWidth="2" vectorEffect="non-scaling-stroke" strokeLinecap="round"/>
      </svg>
      <div className="trend-axis" aria-hidden="true"><span>{dateLabel(days[0].day)}</span><span>{dateLabel(days.at(-1).day)}</span></div>
      <details><summary>Show daily counts</summary><dl className="daily-counts">{days.map(item=><div key={item.day}><dt>{dateLabel(item.day)}</dt><dd>{item.count}</dd></div>)}</dl></details>
    </figure>
  </section>;
}
