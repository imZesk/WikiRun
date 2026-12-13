import { h } from './dom_helpers';

/** The rules, written as a short encyclopedia article. Shared by #/rules and the race "rules" tab. */
export function rules_body(): HTMLElement {
  return h(
    'div',
    { class: 'wr_body_content' },
    h(
      'p',
      {},
      h('b', {}, 'WikiRun'),
      ' is a race through the English ',
      h('a', { href: 'https://en.wikipedia.org/', target: '_blank', rel: 'noopener noreferrer' }, 'Wikipedia'),
      '. You start on one real article and have to reach another one, ',
      h('i', {}, 'only'),
      ' by clicking the links you find inside the text, the infobox, the tables and the navigation boxes at the bottom of each page.',
    ),
    h('h2', {}, 'How to play'),
    h(
      'ol',
      {},
      h('li', {}, 'Read the start and target articles on the ', h('a', { href: '/', target: '_top', 'data-wr_shell_path': '/' }, 'Main page'), ' and press ', h('i', {}, 'Start today’s race'), '.'),
      h('li', {}, 'The whole start article is shown. Blue links are articles: clicking one moves you there and counts as one click (a ', h('i', {}, 'hop'), ').'),
      h(
        'li',
        {},
        'Grey text was a link on Wikipedia but does not count: external sites, references like ',
        h('sup', {}, '[1]'),
        ', files, categories, help and project pages, and articles that do not exist yet. Hover it to see why.',
      ),
      h('li', {}, 'Keep threading your way from article to article until you land on the target.'),
    ),
    h('h2', {}, 'Rules'),
    h(
      'ul',
      {},
      h('li', {}, 'You have ', h('b', {}, '5 minutes'), '. There is no limit on clicks, but every click costs points.'),
      h('li', {}, 'There is no back button and no search box. You may go back to an article by finding a link to it.'),
      h('li', {}, 'Redirects count as the article they point to, so “Notch” reaches “Markus Persson”.'),
      h('li', {}, 'You may give up at any time from the ', h('i', {}, 'race'), ' box on the left. A race you give up scores 0.'),
      h(
        'li',
        {},
        'Every article is frozen at one ',
        h('i', {}, 'revision'),
        ' for the whole UTC day, so every runner sees exactly the same pages.',
      ),
    ),
    h('h2', {}, 'Scoring'),
    h('p', {}, 'If you reach the target:'),
    h('p', { class: 'wr_formula' }, h('code', {}, 'score = 1000 − 50 × clicks − seconds')),
    h('p', {}, 'Running out of time or giving up scores 0. After the race you can compare your route with a short route WikiRun found.'),
    h(
      'table',
      { class: 'wikitable' },
      h('caption', {}, 'Examples'),
      h('tr', {}, h('th', {}, 'Clicks'), h('th', {}, 'Time'), h('th', {}, 'Score')),
      h('tr', {}, h('td', {}, '3'), h('td', {}, '45 s'), h('td', {}, '805')),
      h('tr', {}, h('td', {}, '5'), h('td', {}, '94 s'), h('td', {}, '656')),
      h('tr', {}, h('td', {}, '12'), h('td', {}, '280 s'), h('td', {}, '120')),
    ),
    h('h2', {}, 'Daily race and practice'),
    h(
      'ul',
      {},
      h('li', {}, h('b', {}, 'Daily race'), ': one race per UTC day, the same for everybody. You get ', h('b', {}, 'one ranked attempt'), ' and it goes on the ', h('a', { href: '/leaderboards', target: '_top', 'data-wr_shell_path': '/leaderboards' }, 'leaderboard'), '.'),
      h('li', {}, h('b', {}, 'Practice race'), ': a random pair of articles, as many times as you like. Practice races are never ranked, and you may ask for a hint.'),
    ),
  );
}
