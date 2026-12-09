import React from 'react';

const dateLabel = day => new Intl.DateTimeFormat('en-IN',{day:'numeric',month:'short',timeZone:'UTC'}).format(new Date(day+'T00:00:00Z'));

export function RegistrationTrend({days}) {
  const maximum=Math.max(1,...days.map(item=>item.count));
  const total=days.reduce((sum,item)=>sum+item.count,0);
  return <section className="trend-section" aria-labelledby="trend-title">
    <div className="section-heading"><h2 id="trend-title">Registrations over time</h2><span className="help">Last 14 days · UTC</span></div>
    <figure className="trend-figure">
      <figcaption>{total} {total===1?'registration':'registrations'} in this period</figcaption>
      <div className="trend-chart" aria-hidden="true">
        {days.map(item=><div className="trend-column" key={item.day} title={`${dateLabel(item.day)}: ${item.count}`}>
          <div className="trend-bar" style={{'--bar-height':`${100*item.count/maximum}%`}}/>
        </div>)}
      </div>
      <div className="trend-axis" aria-hidden="true"><span>{dateLabel(days[0].day)}</span><span>{dateLabel(days.at(-1).day)}</span></div>
      <details><summary>Show daily counts</summary><dl className="daily-counts">{days.map(item=><div key={item.day}><dt>{dateLabel(item.day)}</dt><dd>{item.count}</dd></div>)}</dl></details>
    </figure>
  </section>;
}
