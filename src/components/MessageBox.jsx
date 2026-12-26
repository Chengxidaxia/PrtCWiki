import { AlertIcon, CheckIcon, InfoIcon } from './Icons.jsx';

export function MessageBox({ type = 'notice', title, children, actions, icon }) {
  const defaultIcon =
    type === 'error' ? (
      <AlertIcon size={18} />
    ) : type === 'success' ? (
      <CheckIcon size={18} />
    ) : (
      <InfoIcon size={18} />
    );

  return (
    <div className={`mw-message-box mw-message-box-${type}`} role={type === 'error' ? 'alert' : 'status'}>
      <div className="mw-message-box-icon">{icon || defaultIcon}</div>
      <div className="mw-message-box-body">
        {title ? <div className="mw-message-box-title">{title}</div> : null}
        <div className="mw-message-box-content">{children}</div>
        {actions ? <div className="mw-message-box-actions">{actions}</div> : null}
      </div>
    </div>
  );
}

export function LoadingPanel({ label = '正在从 GitHub 加载维基数据…' }) {
  return (
    <div className="wiki-loading-panel">
      <div className="wiki-spinner" aria-hidden="true" />
      <p>{label}</p>
    </div>
  );
}
