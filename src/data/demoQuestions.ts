import { CURRENT_EVENT } from './event';
import type { CategoryId, Difficulty, Locale, OptionId, Question, QuestionTranslation } from '../types/domain';

/**
 * Banco de demostración de la fase 1.
 * La versión definitiva tendrá 200 preguntas clasificatorias.
 * Aquí hay 25, publicadas y completas, para poder jugar una partida de 20.
 */

type Localized = [prompt: string, a: string, b: string, c: string];

interface BankItem {
  id: string;
  category: CategoryId;
  difficulty: Difficulty;
  correct: OptionId;
  es: Localized;
  ca: Localized;
  en: Localized;
}

function translation(locale: Locale, values: Localized): QuestionTranslation {
  return {
    locale,
    prompt: values[0],
    options: [
      { id: 'a', text: values[1] },
      { id: 'b', text: values[2] },
      { id: 'c', text: values[3] },
    ],
  };
}

function bankQuestion(item: BankItem): Question {
  return {
    id: item.id,
    eventId: CURRENT_EVENT.id,
    category: item.category,
    difficulty: item.difficulty,
    status: 'published',
    correctOptionId: item.correct,
    translations: {
      es: translation('es', item.es),
      ca: translation('ca', item.ca),
      en: translation('en', item.en),
    },
  };
}

const ITEMS: BankItem[] = [
  {
    id: 'q-001',
    category: 'geography',
    difficulty: 'easy',
    correct: 'a',
    es: ['¿Cuál es la capital de Francia?', 'París', 'Lyon', 'Marsella'],
    ca: ['Quina és la capital de França?', 'París', 'Lió', 'Marsella'],
    en: ['What is the capital of France?', 'Paris', 'Lyon', 'Marseille'],
  },
  {
    id: 'q-002',
    category: 'science',
    difficulty: 'easy',
    correct: 'a',
    es: ['¿Qué planeta del sistema solar está más cerca del Sol?', 'Mercurio', 'Venus', 'Marte'],
    ca: ['Quin planeta del sistema solar és més a prop del Sol?', 'Mercuri', 'Venus', 'Mart'],
    en: ['Which planet in the Solar System is closest to the Sun?', 'Mercury', 'Venus', 'Mars'],
  },
  {
    id: 'q-003',
    category: 'science',
    difficulty: 'easy',
    correct: 'b',
    es: ['¿Cuál es la fórmula química del agua?', 'CO₂', 'H₂O', 'NaCl'],
    ca: ["Quina és la fórmula química de l'aigua?", 'CO₂', 'H₂O', 'NaCl'],
    en: ['What is the chemical formula of water?', 'CO₂', 'H₂O', 'NaCl'],
  },
  {
    id: 'q-004',
    category: 'literature',
    difficulty: 'easy',
    correct: 'a',
    es: [
      '¿Quién escribió Don Quijote de la Mancha?',
      'Miguel de Cervantes',
      'William Shakespeare',
      'Federico García Lorca',
    ],
    ca: ['Qui va escriure El Quixot?', 'Miguel de Cervantes', 'William Shakespeare', 'Federico García Lorca'],
    en: ['Who wrote Don Quixote?', 'Miguel de Cervantes', 'William Shakespeare', 'Federico García Lorca'],
  },
  {
    id: 'q-005',
    category: 'geography',
    difficulty: 'easy',
    correct: 'c',
    es: ['¿Cuál es el océano más grande de la Tierra?', 'Atlántico', 'Índico', 'Pacífico'],
    ca: ["Quin és l'oceà més gran de la Terra?", 'Atlàntic', 'Índic', 'Pacífic'],
    en: ['What is the largest ocean on Earth?', 'Atlantic', 'Indian', 'Pacific'],
  },
  {
    id: 'q-006',
    category: 'science',
    difficulty: 'easy',
    correct: 'b',
    es: ['¿Cuántos lados tiene un hexágono?', '5', '6', '8'],
    ca: ['Quants costats té un hexàgon?', '5', '6', '8'],
    en: ['How many sides does a hexagon have?', '5', '6', '8'],
  },
  {
    id: 'q-007',
    category: 'culture',
    difficulty: 'easy',
    correct: 'a',
    es: ['¿Cuál es la moneda oficial de Japón?', 'Yen', 'Won', 'Yuan'],
    ca: ['Quina és la moneda oficial del Japó?', 'Ien', 'Won', 'Iuan'],
    en: ['What is the official currency of Japan?', 'Yen', 'Won', 'Yuan'],
  },
  {
    id: 'q-008',
    category: 'art',
    difficulty: 'medium',
    correct: 'b',
    es: ['¿Quién pintó La Gioconda?', 'Miguel Ángel', 'Leonardo da Vinci', 'Rafael'],
    ca: ['Qui va pintar La Gioconda?', 'Miquel Àngel', 'Leonardo da Vinci', 'Rafael'],
    en: ['Who painted the Mona Lisa?', 'Michelangelo', 'Leonardo da Vinci', 'Raphael'],
  },
  {
    id: 'q-009',
    category: 'science',
    difficulty: 'easy',
    correct: 'a',
    es: ['¿Qué gas absorben las plantas durante la fotosíntesis?', 'Dióxido de carbono', 'Oxígeno', 'Nitrógeno'],
    ca: ['Quin gas absorbeixen les plantes durant la fotosíntesi?', 'Diòxid de carboni', 'Oxigen', 'Nitrogen'],
    en: ['Which gas do plants absorb during photosynthesis?', 'Carbon dioxide', 'Oxygen', 'Nitrogen'],
  },
  {
    id: 'q-010',
    category: 'history',
    difficulty: 'medium',
    correct: 'b',
    es: ['¿En qué año pisó la Luna el ser humano por primera vez?', '1965', '1969', '1972'],
    ca: ["En quin any va trepitjar la Lluna l'ésser humà per primera vegada?", '1965', '1969', '1972'],
    en: ['In which year did humans first set foot on the Moon?', '1965', '1969', '1972'],
  },
  {
    id: 'q-011',
    category: 'science',
    difficulty: 'easy',
    correct: 'a',
    es: ['¿Cuál es el planeta más grande del sistema solar?', 'Júpiter', 'Saturno', 'Neptuno'],
    ca: ['Quin és el planeta més gran del sistema solar?', 'Júpiter', 'Saturn', 'Neptú'],
    en: ['What is the largest planet in the Solar System?', 'Jupiter', 'Saturn', 'Neptune'],
  },
  {
    id: 'q-012',
    category: 'geography',
    difficulty: 'medium',
    correct: 'c',
    es: ['¿Cuál es la capital de Australia?', 'Sídney', 'Melbourne', 'Canberra'],
    ca: ["Quina és la capital d'Austràlia?", 'Sydney', 'Melbourne', 'Canberra'],
    en: ['What is the capital of Australia?', 'Sydney', 'Melbourne', 'Canberra'],
  },
  {
    id: 'q-013',
    category: 'science',
    difficulty: 'medium',
    correct: 'a',
    es: ['¿Qué elemento químico tiene el número atómico 1?', 'Hidrógeno', 'Helio', 'Oxígeno'],
    ca: ['Quin element químic té el número atòmic 1?', 'Hidrogen', 'Heli', 'Oxigen'],
    en: ['Which chemical element has atomic number 1?', 'Hydrogen', 'Helium', 'Oxygen'],
  },
  {
    id: 'q-014',
    category: 'geography',
    difficulty: 'medium',
    correct: 'b',
    es: ['¿En qué país se encuentra Machu Picchu?', 'México', 'Perú', 'Bolivia'],
    ca: ['A quin país es troba Machu Picchu?', 'Mèxic', 'Perú', 'Bolívia'],
    en: ['In which country is Machu Picchu?', 'Mexico', 'Peru', 'Bolivia'],
  },
  {
    id: 'q-015',
    category: 'art',
    difficulty: 'medium',
    correct: 'a',
    es: ['¿Quién compuso Las cuatro estaciones?', 'Antonio Vivaldi', 'Johann Sebastian Bach', 'Wolfgang Amadeus Mozart'],
    ca: ['Qui va compondre Les quatre estacions?', 'Antonio Vivaldi', 'Johann Sebastian Bach', 'Wolfgang Amadeus Mozart'],
    en: ['Who composed The Four Seasons?', 'Antonio Vivaldi', 'Johann Sebastian Bach', 'Wolfgang Amadeus Mozart'],
  },
  {
    id: 'q-016',
    category: 'geography',
    difficulty: 'medium',
    correct: 'b',
    es: ['¿Cuál es la capital de Canadá?', 'Toronto', 'Ottawa', 'Montreal'],
    ca: ['Quina és la capital del Canadà?', 'Toronto', 'Ottawa', 'Mont-real'],
    en: ['What is the capital of Canada?', 'Toronto', 'Ottawa', 'Montreal'],
  },
  {
    id: 'q-017',
    category: 'science',
    difficulty: 'easy',
    correct: 'a',
    es: ['¿A qué temperatura, en grados Celsius, hierve el agua al nivel del mar?', '100 °C', '90 °C', '80 °C'],
    ca: ["A quina temperatura, en graus Celsius, bull l'aigua al nivell del mar?", '100 °C', '90 °C', '80 °C'],
    en: ['At what temperature, in degrees Celsius, does water boil at sea level?', '100 °C', '90 °C', '80 °C'],
  },
  {
    id: 'q-018',
    category: 'literature',
    difficulty: 'easy',
    correct: 'c',
    es: ['¿Quién escribió Romeo y Julieta?', 'Charles Dickens', 'Jane Austen', 'William Shakespeare'],
    ca: ['Qui va escriure Romeu i Julieta?', 'Charles Dickens', 'Jane Austen', 'William Shakespeare'],
    en: ['Who wrote Romeo and Juliet?', 'Charles Dickens', 'Jane Austen', 'William Shakespeare'],
  },
  {
    id: 'q-019',
    category: 'science',
    difficulty: 'medium',
    correct: 'b',
    es: ['¿Cuál es el número primo más pequeño?', '1', '2', '3'],
    ca: ['Quin és el nombre primer més petit?', '1', '2', '3'],
    en: ['What is the smallest prime number?', '1', '2', '3'],
  },
  {
    id: 'q-020',
    category: 'geography',
    difficulty: 'medium',
    correct: 'a',
    es: ['¿Cuál es el río más largo de la península ibérica?', 'Tajo', 'Ebro', 'Duero'],
    ca: ['Quin és el riu més llarg de la península Ibèrica?', 'Tajo', 'Ebre', 'Duero'],
    en: ['What is the longest river on the Iberian Peninsula?', 'Tagus', 'Ebro', 'Douro'],
  },
  {
    id: 'q-021',
    category: 'sports',
    difficulty: 'easy',
    correct: 'a',
    es: ['¿Cuántos jugadores de un equipo hay sobre el campo en un partido de fútbol?', '11', '10', '9'],
    ca: ["Quants jugadors d'un equip hi ha al camp en un partit de futbol?", '11', '10', '9'],
    en: ['How many players from one team are on the field in a football (soccer) match?', '11', '10', '9'],
  },
  {
    id: 'q-022',
    category: 'technology',
    difficulty: 'easy',
    correct: 'a',
    es: ['¿Qué significa la sigla «www» en una dirección web?', 'World Wide Web', 'World Wide Window', 'Wireless Web World'],
    ca: ['Què significa la sigla «www» en una adreça web?', 'World Wide Web', 'World Wide Window', 'Wireless Web World'],
    en: ['What does the acronym «www» stand for in a web address?', 'World Wide Web', 'World Wide Window', 'Wireless Web World'],
  },
  {
    id: 'q-023',
    category: 'nature',
    difficulty: 'medium',
    correct: 'b',
    es: ['¿Cuál es el mamífero terrestre más grande?', 'Rinoceronte blanco', 'Elefante africano', 'Hipopótamo'],
    ca: ['Quin és el mamífer terrestre més gran?', 'Rinoceront blanc', 'Elefant africà', 'Hipopòtam'],
    en: ['What is the largest land mammal?', 'White rhinoceros', 'African elephant', 'Hippopotamus'],
  },
  {
    id: 'q-024',
    category: 'history',
    difficulty: 'medium',
    correct: 'a',
    es: ['¿Quién fue el primer presidente de Estados Unidos?', 'George Washington', 'Abraham Lincoln', 'Thomas Jefferson'],
    ca: ['Qui va ser el primer president dels Estats Units?', 'George Washington', 'Abraham Lincoln', 'Thomas Jefferson'],
    en: ['Who was the first president of the United States?', 'George Washington', 'Abraham Lincoln', 'Thomas Jefferson'],
  },
  {
    id: 'q-025',
    category: 'science',
    difficulty: 'hard',
    correct: 'c',
    es: ['¿Cuál es la velocidad aproximada de la luz en el vacío?', '3.000 km/s', '150.000 km/s', '300.000 km/s'],
    ca: ['Quina és la velocitat aproximada de la llum al buit?', '3.000 km/s', '150.000 km/s', '300.000 km/s'],
    en: ['What is the approximate speed of light in a vacuum?', '3,000 km/s', '150,000 km/s', '300,000 km/s'],
  },
];

export const DEMO_QUESTIONS: Question[] = ITEMS.map(bankQuestion);
