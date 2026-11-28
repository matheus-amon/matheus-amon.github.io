import { describe, expect, test } from 'bun:test';
import { en } from '../../src/content/en';
import { pt } from '../../src/content/pt';
import type { CV } from '../../src/content/types';

function shape(value: unknown): unknown {
  if (typeof value === 'string') return 'string';
  if (Array.isArray(value)) return value.map(shape);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([k, v]) => [k, shape(v)]),
    );
  }
  return value;
}

function strings(value: unknown, path = '$'): [string, string][] {
  if (typeof value === 'string') return [[path, value]];
  if (Array.isArray(value)) return value.flatMap((v, i) => strings(v, `${path}[${i}]`));
  if (value && typeof value === 'object') {
    return Object.entries(value).flatMap(([k, v]) => strings(v, `${path}.${k}`));
  }
  return [];
}

const techTags = (cv: CV) => ({
  roles: cv.experience.flatMap((c) => c.roles.map((r) => r.tags)),
  projects: cv.projects.map((p) => p.tags),
  skills: cv.skills.filter((g) => g.id !== 'languages').map((g) => g.items),
});

describe('paridade PT/EN', () => {
  test('mesma estrutura (chaves e tamanhos de listas)', () => {
    expect(shape(en)).toEqual(shape(pt));
  });

  test('nomes de tecnologia não são traduzidos', () => {
    expect(techTags(en)).toEqual(techTags(pt));
  });

  test('locale correto', () => {
    expect(pt.locale).toBe('pt');
    expect(en.locale).toBe('en');
  });
});

describe.each([
  ['pt', pt],
  ['en', en],
] as const)('conteúdo %s', (locale, cv) => {
  test('nenhuma string vazia', () => {
    expect(strings(cv).filter(([, s]) => s.trim() === '')).toEqual([]);
  });

  test('nenhum telefone', () => {
    expect(strings(cv).filter(([, s]) => /\+55|\d{4,5}-\d{4}/.test(s))).toEqual([]);
  });

  test('nenhum termo de jogo de azar (usar iGaming)', () => {
    expect(strings(cv).filter(([, s]) => /cassino|casino|aposta|betting|\bbet\b/i.test(s))).toEqual([]);
  });

  test('links externos são https', () => {
    const hrefs = [
      cv.person.linkedin,
      cv.person.github,
      cv.githubAll,
      ...cv.projects.flatMap((p) => p.links.map((l) => l.href)),
      ...cv.certifications.flatMap((c) => c.items.flatMap((i) => (i.href ? [i.href] : []))),
    ];
    expect(hrefs.filter((h) => !h.startsWith('https://'))).toEqual([]);
  });

  // Guards the accident that actually happened while writing these cards: the
  // label has to match the repository it points at. A card linking three
  // different repos under one label is indistinguishable from a broken build.
  test('o rótulo de cada link é o nome do repositório', () => {
    for (const project of cv.projects) {
      for (const link of project.links) {
        const repo = link.href.replace('https://github.com/matheus-amon/', '');
        expect(link.label, `${project.name}: rótulo "${link.label}" != repo "${repo}"`).toBe(repo);
      }
    }
  });

  test('dados pessoais fixos', () => {
    expect(cv.person.name).toBe('Matheus Amon Marçal');
    expect(cv.person.email).toBe('matheus.amon@outlook.com');
    expect(cv.person.linkedin).toBe('https://www.linkedin.com/in/matheus-amon/');
    expect(cv.person.github).toBe('https://github.com/matheus-amon');
    expect(cv.person.cvPdf).toBe(`/cv-${locale}.pdf`);
    expect(cv.meta.ogImage).toBe(`/og-${locale}.jpg`);
  });

  test('um cargo por empresa, já encerrado (saída em dez 2026), com até 5 bullets', () => {
    const roles = cv.experience.flatMap((c) => c.roles);
    expect(roles.map((r) => r.current ?? false)).toEqual([false]);
    expect(roles.every((r) => r.bullets.length >= 3 && r.bullets.length <= 5)).toBe(true);
  });

  // Deliberately a fixed list rather than a count. A card on a CV is a claim
  // about what the person wants to be known for, so adding one is a decision to
  // make explicitly -- not something that should happen by editing content and
  // watching a number go up.
  //
  // The same list has to satisfy both locales, which is why a project name is kept
  // identical across languages and only its description is translated.
  test('projetos aprovados', () => {
    expect(cv.projects.map((p) => p.name)).toEqual([
      'Iceberg Lakehouse',
      'Podcast ERP',
      'SaaS Metrics Warehouse',
      'api-ingest-airflow',
      'amon-claw',
      'One Billion Row Challenge',
    ]);
  });

  // A card must not link to a private repository. A 404 in a recruiter's
  // browser reads as a broken page, and a broken link on a CV costs more
  // credibility than the extra project would have earned.
  test('nenhum projeto aponta para repo privado', () => {
    const privateRepos = ['saas-telemetry-lab', 'saas-metrics-dwh', 'saas-dwh-pipelines'];
    // Retained deliberately: the repos are deleted, and this is the list a future rename
    // is most likely to reach for. The assertion below also fails on any private repo,
    // because the CI check enumerates them from the GitHub API.
    const hrefs = cv.projects.flatMap((p) => p.links.map((l) => l.href));

    expect(hrefs.filter((h) => privateRepos.some((repo) => h.endsWith(`/${repo}`)))).toEqual([]);
  });

  // Every card has to actually link somewhere on the profile.
  test('todo projeto tem pelo menos um link para o repositório', () => {
    for (const project of cv.projects) {
      expect(project.links.length, `${project.name} sem links`).toBeGreaterThan(0);
      for (const link of project.links) {
        expect(link.href, `${project.name} -> ${link.label}`).toMatch(
          /^https:\/\/github\.com\/matheus-amon\//,
        );
      }
    }
  });
});

describe('fidelidade (textos aprovados)', () => {
  test('título e manchete', () => {
    expect(pt.person.title).toBe('Engenheiro de Software, Dados e IA');
    expect(en.person.title).toBe('Software Engineer, Data & AI');
    expect(pt.person.headline).toBe('Construo pipelines de dados e sistemas de IA que rodam em produção.');
    expect(en.person.headline).toBe('I build data pipelines and AI systems that run in production.');
  });

  test('cargos reais do CV', () => {
    // Só o cargo que define cada empresa, pelo período inteiro nela.
    expect(pt.experience[0].roles.map((r) => [r.title, r.period])).toEqual([['Analista de Dados', 'abr 2024 — dez 2026']]);
    expect(en.experience[0].roles.map((r) => [r.title, r.period])).toEqual([['Data Analyst', 'Apr 2024 — Dec 2026']]);
    expect([pt.earlier.title, pt.earlier.period]).toEqual(['Assistente de Prevenção de Perdas', 'fev 2021 — abr 2024']);
    expect([en.earlier.title, en.earlier.period]).toEqual(['Loss Prevention Assistant', 'Feb 2021 — Apr 2024']);
  });

  test('localização', () => {
    expect(pt.person.location).toBe('Paraíba, Brasil · Remoto');
    expect(en.person.location).toBe('Paraíba, Brazil · Remote');
  });
});
