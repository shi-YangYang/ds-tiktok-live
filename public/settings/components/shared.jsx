import React from 'react';
import { App, Form } from 'antd';

export function Panel({title, action, children}) {
  return <section className="panel">
    <div className="panel-title"><h2>{title}</h2>{action}</div>{children}
  </section>;
}
export function Field({label, id, children}) {
  return <Form.Item className="field" label={<span>{label}</span>} htmlFor={id}>{children}</Form.Item>;
}
export function useValidation() {
  const {message} = App.useApp();
  return (content, ref) => {
    ref?.current?.focus?.();
    message.warning({key:'validation',content});
    return false;
  };
}
