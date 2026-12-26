export const WIKI_CONFIG = {
  owner: import.meta.env.VITE_WIKI_OWNER || 'Chengxidaxia',
  repo: import.meta.env.VITE_WIKI_REPO || 'traewiki-data',
  branch: import.meta.env.VITE_WIKI_BRANCH || 'main',
  dataPath: import.meta.env.VITE_WIKI_DATA_PATH || 'data',
};

export const API_BASE = '/api';

export const REPO_FULL_NAME = `${WIKI_CONFIG.owner}/${WIKI_CONFIG.repo}`;

export const REPO_URL = `https://github.com/${REPO_FULL_NAME}`;
