import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArticleBody } from '../components/ArticleView.jsx';
import { LoadingPanel, MessageBox } from '../components/MessageBox.jsx';
import { useWiki } from '../context/WikiContext.jsx';
import { describeApiError, fetchRevision } from '../lib/github.js';
import { formatDate, safeDecode } from '../lib/utils.js';

function RevisionScreen({ page, sha }) {
  const { pages } = useWiki();
  const [state, setState] = useState({ status: 'loading', markdown: '', commit: null, error: '' });

  useEffect(() => {
    let cancelled = false;
    setState({ status: 'loading', markdown: '', commit: null, error: '' });
    fetchRevision(page.slug, sha)
      .then((data) => {
        if (!cancelled) {
          setState({ status: 'ready', markdown: data?.content || '', commit: data?.commit || null, error: '' });
        }
      })
      .catch((error) => {
        if (!cancelled) {
          setState({
            status: 'error',
            markdown: '',
            commit: null,
            error: describeApiError(error),
          });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [page.slug, sha]);

  return (
    <article className="mw-body article-page revision-page">
      <h1 className="firstHeading">
        <span className="mw-page-title-main">{page.title}</span>
      </h1>
      <div className="siteSub">来自 PrtCWiki</div>

      <MessageBox type="notice" title="历史版本">
        您正在查看提交 <code>{sha.slice(0, 7)}</code> 中的历史版本
        {state.commit ? (
          <>
            ，由 <strong>{state.commit.authorName}</strong> 于 {formatDate(state.commit.date)} 提交
            {state.commit.message ? <>（{state.commit.message.split('\n')[0]}）</> : null}
          </>
        ) : null}
        。
        <div className="revision-actions">
          <Link className="mw-button mw-button-primary" to={`/wiki/${encodeURIComponent(page.slug)}`}>
            查看当前版本
          </Link>
          <Link className="mw-button" to={`/history/${encodeURIComponent(page.slug)}`}>
            返回修订历史
          </Link>
          <Link className="mw-button mw-button-quiet" to={`/edit/${encodeURIComponent(page.slug)}`}>
            编辑当前页面
          </Link>
        </div>
      </MessageBox>

      {state.status === 'loading' ? <LoadingPanel label="正在读取历史版本…" /> : null}
      {state.status === 'error' ? (
        <MessageBox type="error" title="无法读取该版本">
          {state.error}
        </MessageBox>
      ) : null}
      {state.status === 'ready' ? (
        <ArticleBody page={page} markdown={state.markdown} pages={pages} />
      ) : null}
    </article>
  );
}

export default function RevisionPage() {
  const { slug, sha } = useParams();
  const decodedSlug = safeDecode(slug || '');
  const { findPageBySlug } = useWiki();
  const page = findPageBySlug(decodedSlug);

  if (!page) {
    return (
      <article className="mw-body">
        <h1 className="firstHeading">历史版本</h1>
        <div className="siteSub">来自 PrtCWiki</div>
        <MessageBox type="notice" title="条目不存在">
          找不到对应的条目，无法显示历史版本。
        </MessageBox>
        <p>
          <Link to="/special/all-pages">浏览所有页面</Link> 或 <Link to="/">返回首页</Link>。
        </p>
      </article>
    );
  }

  return <RevisionScreen key={`${page.slug}-${sha}`} page={page} sha={String(sha || '')} />;
}
