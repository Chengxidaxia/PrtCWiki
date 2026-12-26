import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { ArticleBody, TalkBanner } from '../components/ArticleView.jsx';
import { LoadingPanel, MessageBox } from '../components/MessageBox.jsx';
import { useWiki } from '../context/WikiContext.jsx';
import { safeDecode } from '../lib/utils.js';

function ArticleScreen({ page }) {
  const { loadPageContent, pages } = useWiki();
  const location = useLocation();
  const savedState = location.state && location.state.saved ? location.state : null;
  const [state, setState] = useState({ status: 'loading', markdown: '', error: '' });

  const load = useCallback(
    (fresh = false) => {
      let cancelled = false;
      setState({ status: 'loading', markdown: '', error: '' });
      loadPageContent(page, { fresh })
        .then((markdown) => {
          if (!cancelled) setState({ status: 'ready', markdown, error: '' });
        })
        .catch((error) => {
          if (!cancelled) {
            setState({
              status: 'error',
              markdown: '',
              error: error?.message || '读取条目内容失败',
            });
          }
        });
      return () => {
        cancelled = true;
      };
    },
    [page, loadPageContent],
  );

  useEffect(() => {
    const cancel = load(false);
    return cancel;
  }, [load]);

  return (
    <article className="mw-body article-page">
      {savedState ? (
        <MessageBox type="success" title="保存成功">
          您对“{savedState.savedTitle || page.title}”的编辑已提交到 GitHub 仓库
          {savedState.commitSha ? (
            <>
              （提交{' '}
              <code>{String(savedState.commitSha).slice(0, 7)}</code>）
            </>
          ) : null}
          。
        </MessageBox>
      ) : null}

      <h1 className="firstHeading">
        <span className="mw-page-title-main">{page.title}</span>
      </h1>
      <div className="siteSub">来自 PrtCWiki</div>

      <TalkBanner page={page} pages={pages} />

      {state.status === 'loading' ? <LoadingPanel label="正在读取条目正文…" /> : null}

      {state.status === 'error' ? (
        <MessageBox
          type="error"
          title="无法读取条目"
          actions={
            <button type="button" className="mw-button" onClick={() => load(true)}>
              重试
            </button>
          }
        >
          {state.error}
        </MessageBox>
      ) : null}

      {state.status === 'ready' ? (
        <ArticleBody page={page} markdown={state.markdown} pages={pages} />
      ) : null}
    </article>
  );
}

function MissingArticle({ slug, isTalk, title }) {
  const { findPageBySlug } = useWiki();
  const raw = slug || '';
  let resolvedTitle = title;
  let resolvedTalk = isTalk;

  if (raw.startsWith('Talk_') || raw.startsWith('讨论:')) {
    resolvedTalk = true;
    const subjectSlug = raw.startsWith('Talk_') ? raw.slice(5) : raw.slice(3);
    const subjectPage = findPageBySlug(subjectSlug);
    resolvedTitle = subjectPage ? `讨论:${subjectPage.title}` : `讨论:${subjectSlug.replace(/_/g, ' ')}`;
  } else if (!resolvedTitle) {
    resolvedTitle = raw.replace(/_/g, ' ') || '未知页面';
  }

  const createSlug = resolvedTalk
    ? raw.startsWith('Talk_')
      ? raw
      : `Talk_${raw.replace(/_/g, ' ').replace(/\s+/g, '_')}`
    : raw || resolvedTitle.replace(/\s+/g, '_');

  const createHref = `/new?title=${encodeURIComponent(resolvedTitle)}&slug=${encodeURIComponent(createSlug)}`;

  return (
    <article className="mw-body article-page">
      <h1 className="firstHeading">
        <span className="mw-page-title-main">{resolvedTitle}</span>
      </h1>
      <div className="siteSub">来自 PrtCWiki</div>
      <MessageBox type="notice" title="页面不存在">
        PrtCWiki 尚无名为“{resolvedTitle}”的{resolvedTalk ? '讨论页' : '条目'}。您可以创建它，或先在站内搜索相关内容。
      </MessageBox>
      <div className="missing-actions">
        <Link className="mw-button mw-button-primary" to={createHref}>
          创建{resolvedTalk ? '本讨论页' : '此页面'}
        </Link>
        <Link className="mw-button" to={`/special/search?q=${encodeURIComponent(resolvedTitle)}`}>
          搜索“{resolvedTitle}”
        </Link>
        <Link className="mw-button mw-button-quiet" to="/special/all-pages">
          浏览所有页面
        </Link>
      </div>
    </article>
  );
}

export default function ArticlePage() {
  const { slug } = useParams();
  const decoded = safeDecode(slug || '');
  const { findPageBySlug } = useWiki();
  const page = findPageBySlug(decoded);

  if (!page) {
    return <MissingArticle slug={decoded} isTalk={false} title="" />;
  }
  return <ArticleScreen key={page.slug} page={page} />;
}
