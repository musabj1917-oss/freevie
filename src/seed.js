'use strict';

const { countTitles, createTitle } = require('./db');

const SEED_TITLES = [
  {
    type: 'movie',
    external_id: '27205',
    title: 'Inception',
    year: 2010,
    rating: 8.4,
    genres: 'Sci-Fi, Thriller',
    overview:
      'A thief who steals secrets from dreams is offered a chance at redemption if he can plant an idea in a target’s mind.',
    poster_url: 'https://upload.wikimedia.org/wikipedia/en/2/2e/Inception_%282010%29_theatrical_poster.jpg',
    featured: true,
  },
  {
    type: 'movie',
    external_id: '278',
    title: 'The Shawshank Redemption',
    year: 1994,
    rating: 8.7,
    genres: 'Drama',
    overview:
      'A banker wrongly convicted of murder forms an unlikely friendship in prison and quietly plans his escape.',
    poster_url: 'https://upload.wikimedia.org/wikipedia/en/8/81/ShawshankRedemptionMoviePoster.jpg',
  },
  {
    type: 'movie',
    external_id: '238',
    title: 'The Godfather',
    year: 1972,
    rating: 8.7,
    genres: 'Crime, Drama',
    overview:
      'The aging patriarch of a crime dynasty hands control of his empire to his reluctant youngest son.',
    poster_url: 'https://upload.wikimedia.org/wikipedia/en/1/1c/Godfather_ver1.jpg',
  },
  {
    type: 'movie',
    external_id: '680',
    title: 'Pulp Fiction',
    year: 1994,
    rating: 8.5,
    genres: 'Crime, Thriller',
    overview:
      'Interconnected stories of hitmen, a boxer and a gangster’s wife collide in a stylish crime mosaic.',
    poster_url: 'https://upload.wikimedia.org/wikipedia/en/3/3b/Pulp_Fiction_%281994%29_poster.jpg',
  },
  {
    type: 'movie',
    external_id: '155',
    title: 'The Dark Knight',
    year: 2008,
    rating: 8.5,
    genres: 'Action, Crime, Drama',
    overview:
      'Batman faces a chaotic criminal mastermind who pushes him and Gotham City to their limits.',
    poster_url: 'https://upload.wikimedia.org/wikipedia/en/1/1c/The_Dark_Knight_%282008_film%29.jpg',
    featured: true,
  },
  {
    type: 'movie',
    external_id: '157336',
    title: 'Interstellar',
    year: 2014,
    rating: 8.4,
    genres: 'Sci-Fi, Adventure, Drama',
    overview:
      'A former astronaut joins a desperate mission through a wormhole to find a new home for humanity.',
    poster_url: 'https://upload.wikimedia.org/wikipedia/en/b/bc/Interstellar_film_poster.jpg',
    featured: true,
  },
  {
    type: 'movie',
    external_id: '550',
    title: 'Fight Club',
    year: 1999,
    rating: 8.4,
    genres: 'Drama, Thriller',
    overview:
      'An insomniac office worker and a soap salesman build an underground club that spirals out of control.',
    poster_url: 'https://upload.wikimedia.org/wikipedia/en/f/fc/Fight_Club_poster.jpg',
  },
  {
    type: 'movie',
    external_id: '13',
    title: 'Forrest Gump',
    year: 1994,
    rating: 8.5,
    genres: 'Drama, Romance',
    overview:
      'A gentle, simple man witnesses and influences some of the defining moments of the 20th century.',
    poster_url: 'https://upload.wikimedia.org/wikipedia/en/6/67/Forrest_Gump_poster.jpg',
  },
  {
    type: 'movie',
    external_id: '603',
    title: 'The Matrix',
    year: 1999,
    rating: 8.2,
    genres: 'Sci-Fi, Action',
    overview:
      'A hacker learns reality is a simulation and joins a rebellion against the machines that built it.',
    poster_url: 'https://upload.wikimedia.org/wikipedia/en/d/db/The_Matrix.png',
  },
  {
    type: 'movie',
    external_id: '496243',
    title: 'Parasite',
    year: 2019,
    rating: 8.5,
    genres: 'Thriller, Drama',
    overview:
      'A struggling family schemes their way into the lives of a wealthy household, with unexpected consequences.',
    poster_url: 'https://upload.wikimedia.org/wikipedia/en/5/53/Parasite_%282019_film%29.png',
  },
  {
    type: 'movie',
    external_id: '129',
    title: 'Spirited Away',
    year: 2001,
    rating: 8.5,
    genres: 'Animation, Fantasy',
    overview:
      'A young girl stumbles into a spirit world and must work in a magical bathhouse to free her parents.',
    poster_url: 'https://upload.wikimedia.org/wikipedia/en/d/db/Spirited_Away_Japanese_poster.png',
  },
  {
    type: 'movie',
    external_id: '244786',
    title: 'Whiplash',
    year: 2014,
    rating: 8.4,
    genres: 'Drama, Music',
    overview:
      'An ambitious drummer clashes with a ruthless instructor who demands absolute perfection.',
    poster_url: 'https://upload.wikimedia.org/wikipedia/en/0/01/Whiplash_poster.jpg',
  },
  {
    type: 'tv',
    external_id: '1396',
    title: 'Breaking Bad',
    year: 2008,
    rating: 8.9,
    genres: 'Crime, Drama',
    seasons: 5,
    season_episodes: '7,13,13,13,16',
    overview:
      'A high school chemistry teacher turns to crime after a life-changing diagnosis.',
    poster_url: 'https://static.tvmaze.com/uploads/images/original_untouched/501/1253519.jpg',
  },
  {
    type: 'tv',
    external_id: '1399',
    title: 'Game of Thrones',
    year: 2011,
    rating: 8.4,
    genres: 'Fantasy, Drama',
    seasons: 8,
    season_episodes: '10,10,10,10,10,10,7,6',
    overview:
      'Noble houses battle for control of Westeros while an ancient threat stirs in the north.',
    poster_url: 'https://static.tvmaze.com/uploads/images/original_untouched/498/1245274.jpg',
  },
  {
    type: 'tv',
    external_id: '66732',
    title: 'Stranger Things',
    year: 2016,
    rating: 8.6,
    genres: 'Sci-Fi, Mystery',
    seasons: 5,
    season_episodes: '8,9,8,9,8',
    overview:
      'A missing boy, a secret lab and a girl with powers unravel a small town’s supernatural mystery.',
    poster_url: 'https://static.tvmaze.com/uploads/images/original_untouched/595/1489169.jpg',
    featured: true,
  },
  {
    type: 'tv',
    external_id: '100088',
    title: 'The Last of Us',
    year: 2023,
    rating: 8.6,
    genres: 'Drama, Action',
    seasons: 2,
    season_episodes: '9,7',
    overview:
      'A hardened smuggler escorts a teenage girl across a fractured America after a global outbreak.',
    poster_url: 'https://static.tvmaze.com/uploads/images/original_untouched/563/1409008.jpg',
    featured: true,
  },
  {
    type: 'tv',
    external_id: '119051',
    title: 'Wednesday',
    year: 2022,
    rating: 8.0,
    genres: 'Comedy, Mystery',
    seasons: 2,
    season_episodes: '8,8',
    overview:
      'Wednesday Addams navigates mysterious happenings at Nevermore Academy.',
    poster_url: 'https://static.tvmaze.com/uploads/images/original_untouched/657/1643958.jpg',
  },
  {
    type: 'tv',
    external_id: '1668',
    title: 'Friends',
    year: 1994,
    rating: 8.4,
    genres: 'Comedy, Romance',
    seasons: 10,
    season_episodes: '24,24,25,24,24,25,24,24,23,18',
    overview: 'Six friends navigate love, work and life in New York City.',
    poster_url: 'https://static.tvmaze.com/uploads/images/original_untouched/41/104565.jpg',
  },
  {
    type: 'tv',
    external_id: '2316',
    title: 'The Office',
    year: 2005,
    rating: 8.6,
    genres: 'Comedy',
    seasons: 9,
    season_episodes: '6,22,25,14,26,26,24,24,23',
    overview:
      'A mockumentary following the everyday absurdities of a paper company branch.',
    poster_url: 'https://static.tvmaze.com/uploads/images/original_untouched/481/1204342.jpg',
  },
  {
    type: 'tv',
    external_id: '71446',
    title: 'Money Heist',
    year: 2017,
    rating: 8.2,
    genres: 'Crime, Thriller',
    seasons: 5,
    season_episodes: '9,6,8,8,10',
    overview:
      'A mysterious mastermind plans the biggest heist in history with a team of strangers.',
    poster_url: 'https://static.tvmaze.com/uploads/images/original_untouched/430/1076004.jpg',
  },
  {
    type: 'tv',
    external_id: '93405',
    title: 'Squid Game',
    year: 2021,
    rating: 7.8,
    genres: 'Thriller, Drama',
    seasons: 3,
    season_episodes: '9,7,6',
    overview:
      'Debt-ridden contestants enter a deadly competition for a life-changing prize.',
    poster_url: 'https://static.tvmaze.com/uploads/images/original_untouched/576/1440521.jpg',
  },
  {
    type: 'tv',
    external_id: '70523',
    title: 'Dark',
    year: 2017,
    rating: 8.4,
    genres: 'Sci-Fi, Mystery',
    seasons: 3,
    season_episodes: '10,10,8',
    overview:
      'A missing child reveals a time-travel conspiracy spanning generations in a small German town.',
    poster_url: 'https://static.tvmaze.com/uploads/images/original_untouched/504/1262352.jpg',
  },
  {
    type: 'tv',
    external_id: '60059',
    title: 'Better Call Saul',
    year: 2015,
    rating: 8.6,
    genres: 'Crime, Drama',
    seasons: 6,
    season_episodes: '10,10,10,10,10,13',
    overview:
      'The slow transformation of a struggling lawyer into the morally flexible Saul Goodman.',
    poster_url: 'https://static.tvmaze.com/uploads/images/original_untouched/501/1253515.jpg',
  },
  {
    type: 'tv',
    external_id: '94605',
    title: 'Arcane',
    year: 2021,
    rating: 8.7,
    genres: 'Animation, Action',
    seasons: 2,
    season_episodes: '9,9',
    overview:
      'Two sisters end up on opposite sides of a conflict between rival cities and magic.',
    poster_url: 'https://static.tvmaze.com/uploads/images/original_untouched/536/1340287.jpg',
    featured: true,
  },
];

function seedIfEmpty() {
  if (countTitles() > 0) return 0;
  for (const item of SEED_TITLES) createTitle(item);
  return SEED_TITLES.length;
}

module.exports = { SEED_TITLES, seedIfEmpty };
