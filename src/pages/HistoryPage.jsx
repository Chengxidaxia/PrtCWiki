import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { LoadingPanel, MessageBox } from '../components/MessageBox.jsx';
import { REPO_URL, WIKI_CONFIG } from '../config.js';
import { useWiki } from '../context/WikiContext.jsx';
import { describeApiError, fetchPageHistory } from '../lib/github.js';
import { formatDate, safeDecode } from '../lib/utils.js';

function HistoryScreen({ page }) {
  const [state, setState] = useState({ status: 'loading', items: [], error: '' });
  const commitPath = `${WIKI_CONFIG.dataPath}/pages/${page.file}`;

  useEffect(() => {
    let cancelled = false;
    setState({ status: 'loading', items: [], error: '' });
    fetchPageHistory(page.slug, 50)
      .then((data) => {
        if (!cancelled) setState({ status: 'ready', items: data?.items || [], error: '' });
      })
      .catch((error) => {
        if (!cancelled) {
          setState({
            status: 'error',
            items: [],
            error: describeApiError(error),
          });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [page.slug, page.updatedAt]);

  const githubHistoryUrl = `${REPO_URL}/commits/${WIKI_CONFIG.branch}/${commitPath}`;

  return (
    <article className="mw-body history-page">
      <h1 className="firstHeading">
        <span className="mw-page-title-main">“{page.title}”的修订历史</span>
      </h1>
      <div className="siteSub">来自 PrtCWiki</div>
      <p className="page-helper-links">
        <Link to={`/wiki/${encodeURIComponent(page.slug)}`}>← 查看当前版本</Link>
        <span> · </span>
        <Link to={`/edit/${encodeURIComponent(page.slug)}`}>编辑本页</Link>
        <span> · </span>
        <a href={githubHistoryUrl} target="_blank" rel="noreferrer" className="external">
          在 GitHub 查看完整历史
        </a>
      </p>

      {state.status === 'loading' ? <LoadingPanel label="正在读取修订历史…" /> : null}

      {state.status === 'error' ? (
        <>
          <MessageBox type="warning" title="无法读取 GitHub 提交历史">
            {state.error}
          </MessageBox>
          <table className="wikitable history-table">
            <thead>
              <tr>
                <th>日期时间</th>
                <th>说明</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>{formatDate(page.updatedAt)}</td>
                <td>页面索引记录的最后更新时间</td>
                <td>
                  <Link to={`/wiki/${encodeURIComponent(page.slug)}`}>查看当前版本</Link>
                </td>
              </tr>
            </tbody>
          </table>
        </>
      ) : null}

      {state.status === 'ready' && state.items.length === 0 ? (
        <MessageBox type="notice">该页面暂无提交记录。</MessageBox>
      ) : null}

      {state.status === 'ready' && state.items.length > 0 ? (
        <>
          <p className="page-intro">
            以下列出该条目文件的 {state.items.length} 条 GitHub 提交记录。点击“查看”可阅读对应的历史版本。
          </p>
          <table className="wikitable history-table">
            <thead>
              <tr>
                <th>日期时间</th>
                <th>提交者</th>
                <th>提交说明</th>
                <th>提交</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              {state.items.map((commit, index) => (
                <tr key={commit.sha}>
                  <td className="history-date">
                    {formatDate(commit.date)}
                    {index === 0 ? <span className="current-tag">当前</span> : null}
                  </td>
                  <td>{commit.authorName}</td>
                  <td className="history-message">{commit.message.split('\n')[0]}</td>
                  <td>
                    {commit.htmlUrl ? (
                      <a href={commit.htmlUrl} target="_blank" rel="noreferrer" className="external">
                        {commit.sha.slice(0, 7)}
                      </a>
                    ) : (
                      <code>{commit.sha.slice(0, 7)}</code>
                    )}
                  </td>
                  <td>
                    <Link to={`/revision/${encodeURIComponent(page.slug)}/${commit.sha}`}>查看</Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      ) : null}
    </article>
  );
}

export default function HistoryPage() {
  const { slug } = useParams();
  const decoded = safeDecode(slug || '');
  const { findPageBySlug } = useWiki();
  const page = findPageBySlug(decoded);

  if (!page) {
    return (
      <article className="mw-body">
        <h1 className="firstHeading">修订历史</h1>
        <div className="siteSub">来自 PrtCWiki</div>
        <MessageBox type="notice" title="条目不存在">
          PrtCWiki 中没有名为“{decoded.replace(/_/g, ' ')}”的条目，因此没有修订历史。
        </MessageBox>
        <p>
          <Link to="/special/all-pages">浏览所有页面</Link> 或 <Link to="/">返回首页</Link>。
        </p>
      </article>
    );
  }
  return <HistoryScreen key={page.slug} page={page} />;
}
