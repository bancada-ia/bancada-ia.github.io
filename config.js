// Configuração web do Firebase. A apiKey é pública por natureza (vai para o navegador
// de qualquer visitante); a proteção está nas regras do Firestore (firestore.rules)
// e na restrição da chave no Google Cloud (referenciador HTTP + APIs permitidas).
export const firebaseConfig = {
  apiKey: 'AIzaSyAg4jV9d3fMCaslbQnOjotsn9y_Ao2Tu8I',
  authDomain: 'bancada-31957.firebaseapp.com',
  projectId: 'bancada-31957',
  storageBucket: 'bancada-31957.firebasestorage.app',
  messagingSenderId: '980034218713',
  appId: '1:980034218713:web:435a6da67ffce87ecb2cc8',
  measurementId: 'G-0KQP19SKPJ',
};

// Único administrador (o mesmo e-mail que está em firestore.rules)
export const ADMIN_EMAIL = 'mauriciopav1809@gmail.com';

// Google Analytics 4 (só carrega se o visitante aceitar cookies)
export const GA_ID = 'G-0KQP19SKPJ';
