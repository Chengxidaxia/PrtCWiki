import { HashRouter, Route, Routes } from 'react-router-dom';
import { REPO_FULL_NAME, REPO_URL } from './config.js';
import { WikiProvider, useWiki } from './context/WikiContext.jsx';
import Shell from './components/Shell.jsx';
import { LoadingPanel, MessageBox } from './components/MessageBox.jsx';
import HomePage from './pages/HomePage.jsx';
import ArticlePage from './pages/ArticlePage.jsx';
import EditPage from './pages/EditPage.jsx';
import HistoryPage from './pages/HistoryPage.jsx';
import RevisionPage from './pages/RevisionPage.jsx';
import {
  AllPages,
  CategoryPage,
  NotFoundPage,
  RandomPage,
  RecentChanges,
  SearchPage,
} from './pages/SpecialPages.jsx';

function LoadingView() {
  return (
    <>
      <h1 className="firstHeading">
        <span className="mw-page-title-main">正在加载</span>
      </h1>
      <div className="siteSub">来自 PrtCWiki</div>
      <LoadingPanel label="正在通过后端读取站点配置与页面索引…" />
      <p className="page-intro">
        数据来源：<code>{REPO_FULL_NAME}</code>。首次加载可能需要几秒钟，请稍候。
      </p>
    </>
  );
}

function ErrorView({ error, onRetry }) {
  return (
    <>
      <h1 className="firstHeading">
        <span className="mw-page-title-main">无法加载维基数据</span>
      </h1>
      <div className="siteSub">来自 PrtCWiki</div>
      <MessageBox
        type="error"
        title="后端读取 GitHub 仓库失败"
        actions={
          <>
            <button type="button" className="mw-button mw-button-primary" onClick={onRetry}>
              重试
            </button>
            <a className="mw-button" href={REPO_URL} target="_blank" rel="noreferrer">
              打开数据仓库
            </a>
          </>
        }
      >
        <p>{error}</p>
        <p>
          页面数据由本站后端通过 GitHub API 读取。请稍后重试；如果问题持续出现，请检查后端服务状态与数据仓库{' '}
          <code>{REPO_FULL_NAME}</code> 的可访问性。
        </p>
      </MessageBox>
    </>
  );
}

function AppContent() {
  const { status, loadError, reload } = useWiki();

  let content;
  if (status === 'loading') {
    content = <LoadingView />;
  } else if (status === 'error') {
    content = <ErrorView error={loadError} onRetry={reload} />;
  } else {
    content = (
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/wiki/:slug" element={<ArticlePage />} />
        <Route path="/edit/:slug" element={<EditPage mode="edit" />} />
        <Route path="/new" element={<EditPage mode="new" />} />
        <Route path="/history/:slug" element={<HistoryPage />} />
        <Route path="/revision/:slug/:sha" element={<RevisionPage />} />
        <Route path="/category/:name" element={<CategoryPage />} />
        <Route path="/special/all-pages" element={<AllPages />} />
        <Route path="/special/recent-changes" element={<RecentChanges />} />
        <Route path="/special/search" element={<SearchPage />} />
        <Route path="/special/random" element={<RandomPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    );
  }

  return <Shell>{content}</Shell>;
}

export default function App() {
  return (
    <HashRouter>
      <WikiProvider>
        <AppContent />
      </WikiProvider>
    </HashRouter>
  );
}
