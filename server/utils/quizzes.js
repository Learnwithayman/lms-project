// 🎯 Item 37 (16 Dec, Ayman): the free quizzes that sit under the four sample videos on the
// website's "Our courses" page. A visitor watches a lesson, answers three questions, and gives
// their email to see the result. The email is the whole point: it is a potential customer who
// has already watched a lesson and shown they are interested.
//
// WHY THE QUESTIONS LIVE HERE AND NOT IN THE WEBSITE PAGE:
// the website shows the questions and the choices, but never the right answers. The page sends
// only which choice was picked, and the marking happens here. If the answers were in the page,
// anyone could read them in the page source and the score would mean nothing.
//
// The questions are about the SUBJECT of each lesson, not about a passing detail in the video,
// so they stay correct even if a video is swapped for another one later.

const QUIZZES = {
  quran: {
    title: 'Qur’an: Surah Al-Qiyamah',
    videoId: 'OorSkQz3L-Y',
    questions: [
      {
        q: 'What does the name "Al-Qiyamah" mean?',
        choices: ['The Resurrection', 'The Opening', 'The Cave'],
        answer: 0
      },
      {
        q: 'How does Surah Al-Qiyamah begin?',
        choices: [
          'With an oath by the sun and the moon',
          'With an oath by the Day of Resurrection and the self-reproaching soul',
          'With an oath by the night when it covers'
        ],
        answer: 1
      },
      {
        q: 'Surah Al-Qiyamah is found in which part of the Qur’an?',
        choices: ['The first juz’', 'The middle of the Qur’an', 'Juz’ 29, near the end'],
        answer: 2
      }
    ]
  },

  tajweed: {
    title: 'Tajweed: the rule of Ikhfaa',
    videoId: '4uL4heIIhE0',
    questions: [
      {
        q: 'What does the word "Ikhfaa" mean?',
        choices: ['Hiding the sound', 'Merging two letters', 'Reading the letter clearly'],
        answer: 0
      },
      {
        q: 'Ikhfaa applies to which of these?',
        choices: ['Meem saakin only', 'Noon saakin and tanween', 'The letter alif only'],
        answer: 1
      },
      {
        q: 'How many letters cause Ikhfaa?',
        choices: ['6 letters', '2 letters', '15 letters'],
        answer: 2
      }
    ]
  },

  arabic: {
    title: 'Arabic: your first steps',
    videoId: 'a--i8dBzBY4',
    questions: [
      {
        q: 'What does "MSA" stand for?',
        choices: ['Modern Standard Arabic', 'Muslim Students Association', 'Most Spoken Arabic'],
        answer: 0
      },
      {
        q: 'How is Arabic written?',
        choices: ['Left to right', 'Right to left', 'Top to bottom'],
        answer: 1
      },
      {
        q: 'How many letters are in the Arabic alphabet?',
        choices: ['26', '33', '28'],
        answer: 2
      }
    ]
  },

  islamic: {
    title: 'Islamic studies: the People of the Ditch',
    videoId: 't2V8HUcDq6k',
    questions: [
      {
        q: 'What does "Ashab al-Ukhdud" mean?',
        choices: ['The People of the Ditch', 'The People of the Cave', 'The People of the Elephant'],
        answer: 0
      },
      {
        q: 'In which surah is their story told?',
        choices: ['Surah Al-Fil', 'Surah Al-Buruj', 'Surah Al-Kahf'],
        answer: 1
      },
      {
        q: 'What did the believers choose rather than give up their faith?',
        choices: [
          'They left the city quietly',
          'They agreed to hide their belief',
          'They accepted being thrown into the fire'
        ],
        answer: 2
      }
    ]
  }
};

const quizIds = () => Object.keys(QUIZZES);

// What the website is allowed to see: the questions and the choices, never the answers.
const publicQuiz = (id) => {
  const q = QUIZZES[id];
  if (!q) return null;
  return {
    id,
    title: q.title,
    videoId: q.videoId,
    questions: q.questions.map((x) => ({ q: x.q, choices: x.choices.slice() }))
  };
};

// Mark the answers. `picked` is an array of numbers, one per question, as sent by the page.
// Anything missing or not a number simply counts as wrong, so a broken request cannot throw.
const mark = (id, picked) => {
  const quiz = QUIZZES[id];
  if (!quiz) return null;
  const given = Array.isArray(picked) ? picked : [];
  let score = 0;
  quiz.questions.forEach((question, i) => {
    if (Number(given[i]) === question.answer) score += 1;
  });
  return { score, total: quiz.questions.length, title: quiz.title };
};

module.exports = { QUIZZES, quizIds, publicQuiz, mark };
