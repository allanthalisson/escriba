// Acervo de exemplo: serve para ver como fica a organização sem gastar créditos de IA.
// Os ISBNs foram conferidos no Open Library; livros sem ISBN usam capas geradas.

import { batch } from '@preact/signals';
import { books, proposals, activeProposalId, hasDemo, go } from '../store.js';
import { normalizeProposal } from './proposals.js';

// [título, autores, ano, isbn, idioma, páginas, assuntos, grupoA, grupoB, grupoC]
const BOOKS = [
  ['Dom Casmurro', ['Machado de Assis'], 1899, '', 'pt', 256, ['Romance', 'Clássicos brasileiros'], 'a1', 'b5', 'c8a'],
  ['Memórias Póstumas de Brás Cubas', ['Machado de Assis'], 1881, '', 'pt', 272, ['Romance', 'Clássicos brasileiros'], 'a1', 'b5', 'c8a'],
  ['Grande Sertão: Veredas', ['João Guimarães Rosa'], 1956, '', 'pt', 608, ['Romance', 'Modernismo'], 'a1', 'b5', 'c8a'],
  ['Sagarana', ['João Guimarães Rosa'], 1946, '', 'pt', 336, ['Contos'], 'a1', 'b5', 'c8a'],
  ['Capitães da Areia', ['Jorge Amado'], 1937, '', 'pt', 280, ['Romance'], 'a1', 'b1', 'c8a'],
  ['Vidas Secas', ['Graciliano Ramos'], 1938, '', 'pt', 176, ['Romance', 'Regionalismo'], 'a1', 'b5', 'c8a'],
  ['A Hora da Estrela', ['Clarice Lispector'], 1977, '', 'pt', 88, ['Romance'], 'a1', 'b5', 'c8a'],
  ['O Alquimista', ['Paulo Coelho'], 1988, '', 'pt', 208, ['Romance', 'Fábula'], 'a1', 'b1', 'c8a'],
  ['Quarto de Despejo', ['Carolina Maria de Jesus'], 1960, '', 'pt', 200, ['Diário', 'Literatura brasileira'], 'a1', 'b5', 'c8a'],
  ['1984', ['George Orwell'], 1949, '9780451524935', 'en', 328, ['Ficção', 'Distopia'], 'a2', 'b5', 'c8d'],
  ['Pride and Prejudice', ['Jane Austen'], 1813, '9780141439518', 'en', 480, ['Romance', 'Clássicos'], 'a2', 'b5', 'c8b'],
  ['The Great Gatsby', ['F. Scott Fitzgerald'], 1925, '9780743273565', 'en', 180, ['Ficção', 'Clássicos'], 'a2', 'b1', 'c8b'],
  ['To Kill a Mockingbird', ['Harper Lee'], 1960, '9780061120084', 'en', 336, ['Ficção', 'Clássicos'], 'a2', 'b1', 'c8b'],
  ['One Hundred Years of Solitude', ['Gabriel García Márquez'], 1967, '9780060883287', 'en', 417, ['Realismo mágico'], 'a2', 'b5', 'c8c'],
  ['The Catcher in the Rye', ['J.D. Salinger'], 1951, '9780316769488', 'en', 277, ['Ficção', 'Clássicos'], 'a2', 'b1', 'c8b'],
  ['Dune', ['Frank Herbert'], 1965, '9780441172719', 'en', 688, ['Ficção científica'], 'a3', 'b1', 'c8d'],
  ['Neuromancer', ['William Gibson'], 1984, '9780441569595', 'en', 271, ['Ficção científica', 'Cyberpunk'], 'a3', 'b1', 'c8d'],
  ['Foundation', ['Isaac Asimov'], 1951, '9780553293357', 'en', 255, ['Ficção científica'], 'a3', 'b1', 'c8d'],
  ['The Hobbit', ['J.R.R. Tolkien'], 1937, '9780547928227', 'en', 300, ['Fantasia'], 'a4', 'b1', 'c8d'],
  ["Harry Potter and the Philosopher's Stone", ['J.K. Rowling'], 1997, '9780747532743', 'en', 223, ['Fantasia', 'Juvenil'], 'a4', 'b1', 'c8d'],
  ['Cosmos', ['Carl Sagan'], 1980, '9780345539434', 'en', 396, ['Astronomia', 'Ciência'], 'a5', 'b2', 'c5'],
  ['A Brief History of Time', ['Stephen Hawking'], 1988, '9780553380163', 'en', 212, ['Física', 'Cosmologia'], 'a5', 'b2', 'c5'],
  ['The Selfish Gene', ['Richard Dawkins'], 1976, '9780198788607', 'en', 544, ['Biologia', 'Evolução'], 'a5', 'b2', 'c5'],
  ['Gödel, Escher, Bach', ['Douglas Hofstadter'], 1979, '9780465026562', 'en', 777, ['Lógica', 'Computação', 'Filosofia'], 'a7', 'b2', 'c0'],
  ['Sapiens', ['Yuval Noah Harari'], 2011, '9780062316097', 'en', 464, ['História', 'Antropologia'], 'a6', 'b2', 'c9'],
  ['Guns, Germs, and Steel', ['Jared Diamond'], 1997, '9780393317558', 'en', 528, ['História', 'Geografia'], 'a6', 'b2', 'c9'],
  ['Casa-Grande & Senzala', ['Gilberto Freyre'], 1933, '', 'pt', 560, ['Sociologia', 'Brasil'], 'a6', 'b2', 'c3'],
  ['Raízes do Brasil', ['Sérgio Buarque de Holanda'], 1936, '', 'pt', 232, ['História', 'Brasil'], 'a6', 'b2', 'c3'],
  ['O Povo Brasileiro', ['Darcy Ribeiro'], 1995, '', 'pt', 480, ['Antropologia', 'Brasil'], 'a6', 'b2', 'c3'],
  ['Pedagogia do Oprimido', ['Paulo Freire'], 1968, '', 'pt', 256, ['Educação', 'Pedagogia'], 'a7', 'b2', 'c3'],
  ['Thinking, Fast and Slow', ['Daniel Kahneman'], 2011, '9780374533557', 'en', 499, ['Psicologia', 'Economia comportamental'], 'a7', 'b2', 'c1'],
  ["Man's Search for Meaning", ['Viktor E. Frankl'], 1946, '9780807014295', 'en', 184, ['Psicologia', 'Filosofia'], 'a7', 'b4', 'c1'],
  ['Meditations', ['Marcus Aurelius'], 180, '9780812968255', 'en', 256, ['Filosofia', 'Estoicismo'], 'a7', 'b4', 'c1'],
  ['The Republic', ['Plato'], null, '', 'en', 416, ['Filosofia', 'Política'], 'a7', 'b2', 'c1'],
  ['Clean Code', ['Robert C. Martin'], 2008, '9780132350884', 'en', 464, ['Programação', 'Boas práticas'], 'a8', 'b3', 'c0'],
  ['The Pragmatic Programmer', ['Andrew Hunt', 'David Thomas'], 2019, '9780135957059', 'en', 352, ['Programação'], 'a8', 'b3', 'c0'],
  ['Design Patterns', ['Erich Gamma', 'Richard Helm', 'Ralph Johnson', 'John Vlissides'], 1994, '9780201633610', 'en', 416, ['Programação', 'Arquitetura'], 'a8', 'b3', 'c0'],
  ['Designing Data-Intensive Applications', ['Martin Kleppmann'], 2017, '9781449373320', 'en', 616, ['Bancos de dados', 'Sistemas distribuídos'], 'a8', 'b3', 'c0'],
  ['The Design of Everyday Things', ['Don Norman'], 2013, '9780465050659', 'en', 368, ['Design', 'Usabilidade'], 'a9', 'b3', 'c7'],
  ["Don't Make Me Think", ['Steve Krug'], 2014, '9780321965516', 'en', 216, ['Design', 'Web', 'UX'], 'a9', 'b3', 'c7'],
  ['Ways of Seeing', ['John Berger'], 1972, '9780141035796', 'en', 176, ['Arte', 'Crítica'], 'a9', 'b2', 'c7'],
  ['The Lean Startup', ['Eric Ries'], 2011, '9780307887894', 'en', 336, ['Negócios', 'Empreendedorismo'], 'a10', 'b4', 'c6'],
  ['Zero to One', ['Peter Thiel'], 2014, '9780804139298', 'en', 224, ['Negócios', 'Startups'], 'a10', 'b4', 'c6'],
  ['Atomic Habits', ['James Clear'], 2018, '9780735211292', 'en', 320, ['Autoajuda', 'Hábitos'], 'a10', 'b4', 'c1'],
  ['Deep Work', ['Cal Newport'], 2016, '9781455586691', 'en', 304, ['Produtividade', 'Carreira'], 'a10', 'b4', 'c6'],
  ['The Intelligent Investor', ['Benjamin Graham'], 1949, '9780060555665', 'en', 640, ['Finanças', 'Investimentos'], 'a10', 'b3', 'c6'],
  ['Salt, Fat, Acid, Heat', ['Samin Nosrat'], 2017, '9781476753836', 'en', 480, ['Culinária'], 'a11', 'b3', 'c6'],
  ['Steve Jobs', ['Walter Isaacson'], 2011, '9781451648539', 'en', 656, ['Biografia', 'Tecnologia'], 'a12', 'b4', 'c9'],
  ['Long Walk to Freedom', ['Nelson Mandela'], 1994, '9780316548182', 'en', 768, ['Biografia', 'Política'], 'a12', 'b4', 'c9'],
];

const G = (id, emoji, name, description, parent = null) => ({ id, emoji, name, description, parent });

const SCHEMES = [
  {
    id: 'demo-A',
    key: 7, // índice em BOOKS
    name: 'Por gênero e tema',
    approach: 'Como numa livraria: a literatura é separada por origem e gênero, e a não ficção por assunto.',
    bestFor: 'Quando você quer achar o livro pelo tipo de leitura que está procurando.',
    groups: [
      G('a1', '🌴', 'Literatura brasileira', 'Romances, contos e diários de autores brasileiros'),
      G('a2', '📖', 'Clássicos estrangeiros', 'Romances consagrados de outras línguas'),
      G('a3', '🚀', 'Ficção científica', 'Futuros, tecnologia e distopias espaciais'),
      G('a4', '🧙', 'Fantasia', 'Mundos mágicos e jornadas épicas'),
      G('a5', '🔭', 'Ciência', 'Cosmologia, física e biologia para leigos'),
      G('a6', '🏛️', 'História e sociedade', 'Como chegamos até aqui, e o Brasil em particular'),
      G('a7', '🧠', 'Mente e filosofia', 'Psicologia, ética, lógica e educação'),
      G('a8', '💻', 'Programação', 'Código limpo, padrões e arquitetura'),
      G('a9', '🎨', 'Design e UX', 'Como as coisas são percebidas e usadas'),
      G('a10', '💼', 'Negócios e carreira', 'Startups, finanças e produtividade'),
      G('a11', '🍳', 'Gastronomia', 'Técnica e ciência da cozinha'),
      G('a12', '👤', 'Biografias', 'Vidas que moldaram o mundo'),
    ],
  },
  {
    id: 'demo-B',
    key: 8,
    name: 'Por uso e intenção',
    approach: 'Agrupa pelo que você faz com o livro: ler por prazer, estudar, consultar, se inspirar ou reler.',
    bestFor: 'Quem organiza a estante pela rotina de leitura, e não pelo assunto.',
    groups: [
      G('b1', '🛋️', 'Leitura de fim de semana', 'Envolventes, fáceis de começar e difíceis de largar'),
      G('b2', '🎓', 'Para estudar com calma', 'Densos, com notas e ideias para digerir'),
      G('b3', '🔧', 'Consulta e trabalho', 'Livros de bancada: abrir, achar e usar'),
      G('b4', '⚡', 'Inspiração e hábitos', 'Para recarregar a energia e mudar de rota'),
      G('b5', '🕰️', 'Clássicos para reler', 'Os que valem uma segunda (ou terceira) leitura'),
    ],
  },
  {
    id: 'demo-C',
    key: 9,
    name: 'Estilo biblioteca (CDD)',
    approach: 'Segue as grandes classes da Classificação Decimal de Dewey, com a literatura subdividida por origem.',
    bestFor: 'Acervos grandes que vão crescer: a estrutura é padronizada e estável.',
    groups: [
      G('c0', '💾', '000 · Computação e generalidades', 'Programação, sistemas e obras gerais'),
      G('c1', '🧭', '100 · Filosofia e psicologia', 'Pensamento, mente e comportamento'),
      G('c3', '🤝', '300 · Ciências sociais', 'Sociedade, educação e cultura'),
      G('c5', '🔬', '500 · Ciências naturais', 'Física, astronomia e biologia'),
      G('c6', '⚙️', '600 · Tecnologia e negócios', 'Gestão, finanças e culinária'),
      G('c7', '🖼️', '700 · Artes e design', 'Design, usabilidade e crítica de arte'),
      G('c8', '✍️', '800 · Literatura', 'Ficção e poesia, por origem'),
      G('c8a', '🌴', 'Brasileira', 'Autores de língua portuguesa do Brasil', 'c8'),
      G('c8b', '🎩', 'Língua inglesa', 'Romances do mundo anglófono', 'c8'),
      G('c8c', '🌎', 'Outras línguas', 'Traduções de outras literaturas', 'c8'),
      G('c8d', '🪐', 'Ficção especulativa', 'Ficção científica, fantasia e distopia', 'c8'),
      G('c9', '🗺️', '900 · História e biografia', 'O passado, contado em grande e em pessoa'),
    ],
  },
];

export function loadDemo() {
  if (hasDemo.value) {
    go('organizar');
    return;
  }
  const now = Date.now();
  const demoBooks = BOOKS.map(([title, authors, year, isbn, language, pages, subjects], i) => ({
    id: `demo-${i + 1}`,
    isbn,
    title,
    subtitle: '',
    authors,
    publisher: '',
    year,
    pages,
    language,
    description: '',
    subjects,
    covers: isbn ? [`https://covers.openlibrary.org/b/isbn/${isbn}-M.jpg?default=false`] : [],
    photo: '',
    source: 'demo',
    incomplete: false,
    demo: true,
    addedAt: now - i * 1000,
  }));
  const demoProposals = SCHEMES.map((s) => {
    const assign = {};
    BOOKS.forEach((b, i) => (assign[`demo-${i + 1}`] = b[s.key]));
    return normalizeProposal({ id: s.id, name: s.name, approach: s.approach, bestFor: s.bestFor, groups: s.groups, assign, origin: 'demo', demo: true, status: 'ready', progress: 1 });
  });
  batch(() => {
    books.value = [...books.value, ...demoBooks];
    proposals.value = [...proposals.value, ...demoProposals];
    if (!activeProposalId.value) activeProposalId.value = demoProposals[0].id;
  });
  go('organizar');
}
