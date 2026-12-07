import React from 'react';
import { App, Button, Form, Tooltip } from 'antd';
import {CircleHelp} from 'lucide-react';

export function Panel({title, action, children, className=''}) {
  return <section className={'panel '+className}>
    <div className="panel-title"><h2>{title}</h2>{action}</div>{children}
  </section>;
}
export function SettingsForm({className='',children,...props}) {
  return <Form {...props} layout="horizontal" colon labelAlign="start" labelWrap requiredMark={false} className={'settings-form '+className}>{children}</Form>;
}
export function Field({label, id, children, hint, className=''}) {
  return <Form.Item className={'field '+className} label={<span>{label}</span>} htmlFor={id} extra={hint}>{children}</Form.Item>;
}
export function HelpLabel({children,help}) {
  return <span className="help-label">
    <Tooltip title={help} trigger={['hover','focus','click']}>
      <Button type="text" className="help-icon" aria-label={children+'说明'} icon={<CircleHelp aria-hidden="true"/>}/>
    </Tooltip>
    <span>{children}</span>
  </span>;
}
export function useValidation() {
  const {message} = App.useApp();
  return (content, ref) => {
    ref?.current?.focus?.();
    message.warning({key:'validation',content});
    return false;
  };
}
