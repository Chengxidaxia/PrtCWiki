import { useWiki } from '../context/WikiContext.jsx';
import { GitHubIcon, LockIcon } from './Icons.jsx';
import { MessageBox } from './MessageBox.jsx';

function UserAvatar({ user, size = 32 }) {
  if (!user?.avatarUrl) return null;
  return (
    <img
      className="auth-avatar"
      src={user.avatarUrl}
      alt={`${user.name || user.login} 的头像`}
      width={size}
      height={size}
      referrerPolicy="no-referrer"
    />
  );
}

export function AuthPanel({ compact = false }) {
  const { signIn, authNotice, signedIn, user, signOut, repo } = useWiki();

  if (signedIn) {
    return (
      <div className={`auth-panel auth-panel-signed ${compact ? 'auth-panel-compact' : ''}`}>
        <div className="auth-signed-row">
          <div className="auth-signed-identity">
            <UserAvatar user={user} />
            <div>
              <div className="auth-signed-name">
                {user?.name || user?.login}
                {user?.name && user?.login && user.name !== user.login ? (
                  <span className="auth-signed-login"> @{user.login}</span>
                ) : null}
              </div>
              <div className="auth-signed-sub">已通过 GitHub OAuth 登录，保存编辑时由后端以该账号署名提交到数据仓库。</div>
            </div>
          </div>
          <button type="button" className="mw-button mw-button-quiet" onClick={signOut}>
            退出登录
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className={`auth-panel ${compact ? 'auth-panel-compact' : ''}`}>
      <div className="auth-panel-head">
        <LockIcon size={18} />
        <div>
          <div className="auth-panel-title">使用 GitHub 登录后即可编辑</div>
          <div className="auth-panel-sub">
            PrtCWiki 使用 GitHub OAuth 登录，无需手动填写访问令牌。登录后，后端会以你的 GitHub 身份将编辑内容提交到{' '}
            <code>{repo.fullName}</code> 数据仓库。
          </div>
        </div>
      </div>

      {authNotice ? <MessageBox type="warning">{authNotice}</MessageBox> : null}

      <div className="auth-oauth-actions">
        <button type="button" className="mw-button mw-button-primary auth-github-button" onClick={signIn}>
          <GitHubIcon size={16} /> 使用 GitHub 登录
        </button>
      </div>

      <p className="auth-security-note">
        登录时浏览器会跳转到 GitHub 完成授权，仅申请读取公开资料（<code>read:user</code>）的权限。授权完成后由后端建立会话，GitHub
        访问令牌不会保存到数据库，也不会发送给前端。
      </p>
    </div>
  );
}
