import React from 'react';

export function ResourceSection({id,title,icon,status,summary,actions,children}) {
  return <section className="resource-section resource-item" aria-labelledby={id}>
    <div className="resource-line">
      <div className="resource-copy"><div className="resource-heading"><h3 id={id}>{icon}{title}</h3>{status}</div>
        {summary&&<div className="resource-summary">{summary}</div>}
      </div>
      {actions&&<div className="resource-controls">{actions}</div>}
    </div>
    {children}
  </section>;
}
