// Récupère les postes ouverts de Fynd sur Collective et les écrit dans jobs.json
// (lu ensuite par la section "Postes ouverts" de fynd-it.com). Lancé chaque nuit par GitHub Actions.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';

const ORG = 'cmocn4rmu0gpb29z8chmj5iwm'; // ID recruteur Fynd sur Collective
const API = 'https://api.collective.work/graphql';
const PAGE = 25, MAX_PAGES = 8;
const QUERY = `query PublicPages_SearchJobs($data: PublicPages_SearchJobsInputType!) {
  results: PublicPages_SearchJobs(data: $data) {
    projects { slug name budgetBrief workPreferences isPermanentContract publishedAt projectTypes language
      location { fullNameFrench fullNameEnglish } }
    pagination { total } } }`;

const vars = from => ({ data: { query: '', from, sort: 'Relevance', dailyRates: { from: 0, to: null },
  salaryEur: { frequency: 'Yearly', from: 0, to: null }, companySize: null, industries: [], fundingStages: [],
  startup: false, investors: [], exclusive: false, locations: [], locationsV3: [], skills: [], workPreferences: [],
  hasDailyRate: false, companies: [], fromTopRecruiter: false, contractType: 'All', contractTypes: [],
  offerLanguages: [], recruiterOrganizationId: ORG, externalJobs: true, isDefaultSearch: false } });

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function page(from) {
  for (let attempt = 1; attempt <= 4; attempt++) {
    const r = await fetch(API, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'user-agent': 'fynd-jobs-sync' },
      body: JSON.stringify({ operationName: 'PublicPages_SearchJobs', query: QUERY, variables: vars(from) }),
    });
    if (r.ok) {
      const j = await r.json();
      const res = j?.data?.results;
      if (res?.projects) return res;
      throw new Error('Réponse inattendue : ' + JSON.stringify(j).slice(0, 300));
    }
    console.warn(`Tentative ${attempt} : HTTP ${r.status}`);
    await sleep(attempt * 20000);
  }
  throw new Error('Collective ne répond pas après 4 tentatives');
}

const first = await page(0);
let jobs = first.projects;
const total = first.pagination?.total ?? jobs.length;
for (let p = 1; p < MAX_PAGES && p * PAGE < total; p++) jobs = jobs.concat((await page(p * PAGE)).projects);

jobs = jobs.map(j => ({ ...j, name: (j.name || '').trim() }))
           .sort((a, b) => new Date(b.publishedAt) - new Date(a.publishedAt));

const old = existsSync('jobs.json') ? JSON.parse(readFileSync('jobs.json', 'utf8')) : null;
if (old && JSON.stringify(old.jobs) === JSON.stringify(jobs)) {
  console.log(`Aucun changement (${jobs.length} postes).`);
} else {
  writeFileSync('jobs.json', JSON.stringify({ updatedAt: new Date().toISOString(), total: jobs.length, jobs }, null, 1));
  console.log(`jobs.json mis à jour : ${jobs.length} postes.`);
}
