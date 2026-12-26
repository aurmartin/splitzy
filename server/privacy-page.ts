const CONTACT = "aurmartin@pm.me";
const contactLink = `<a href="mailto:${CONTACT}">${CONTACT}</a>`;

const translations = {
  en: {
    title: "Splitzy privacy policy",
    content: `
      <p>Last updated: December 26, 2026</p>
      <p>Splitzy helps groups share their expenses. It is published by Aurélien Martin, who is responsible for your data. It shows no ads, doesn't sell your data and doesn't track you.</p>

      <h2>What we store</h2>
      <ul>
        <li>Your email address, to sign you in.</li>
        <li>Your groups: their name, the names of the members, the expenses and the reimbursements. Everyone in the group sees them, and anyone with the invitation link can join it.</li>
        <li>When the app fails, a technical report: phone model, app version and details of the error.</li>
      </ul>

      <h2>Receipt photos</h2>
      <p>When you scan a receipt, its photo goes through our server to Google (Gemini), which reads it. We don't keep the photo: only the items, the date and the title are saved with the expense.</p>

      <h2>Services we use</h2>
      <ul>
        <li>Supabase: accounts, groups and expenses.</li>
        <li>Resend: sign-in emails.</li>
        <li>Google Gemini: reading receipts.</li>
        <li>Sentry: error reports.</li>
      </ul>
      <p>Some of them may process data outside the European Union.</p>

      <h2>Deleting your data</h2>
      <p>To delete your account, open Settings from the group list, then tap "Delete my account". This erases your email address and the groups nobody else has joined. In shared groups, your name and the expenses stay visible to the other members.</p>
      <p>A deleted group or expense disappears from the app but stays in our database. To erase it completely, or to delete your account without the app, write to ${contactLink}.</p>

      <h2>Your rights</h2>
      <p>You can ask to see, correct or delete your data by writing to ${contactLink}. You can also complain to your data protection authority.</p>`,
  },
  fr: {
    title: "Confidentialité de Splitzy",
    content: `
      <p>Dernière mise à jour : 26 décembre 2026</p>
      <p>Splitzy aide les groupes à partager leurs dépenses. L'app est éditée par Aurélien Martin, responsable de vos données. Elle n'affiche pas de publicité, ne vend pas vos données et ne suit pas votre activité.</p>

      <h2>Ce que nous enregistrons</h2>
      <ul>
        <li>Votre adresse e-mail, pour vous connecter.</li>
        <li>Vos groupes : leur nom, les noms des membres, les dépenses et les remboursements. Tous les membres du groupe les voient, et toute personne qui a le lien d'invitation peut le rejoindre.</li>
        <li>En cas d'erreur de l'app, un rapport technique : modèle de téléphone, version de l'app et détail de l'erreur.</li>
      </ul>

      <h2>Photos de tickets</h2>
      <p>Quand vous scannez un ticket, sa photo passe par notre serveur, puis par Google (Gemini), qui la lit. Nous ne gardons pas la photo : seuls les articles, la date et le titre sont enregistrés avec la dépense.</p>

      <h2>Services utilisés</h2>
      <ul>
        <li>Supabase : comptes, groupes et dépenses.</li>
        <li>Resend : e-mails de connexion.</li>
        <li>Google Gemini : lecture des tickets.</li>
        <li>Sentry : rapports d'erreur.</li>
      </ul>
      <p>Certains peuvent traiter des données hors de l'Union européenne.</p>

      <h2>Supprimer vos données</h2>
      <p>Pour supprimer votre compte, ouvrez les réglages depuis la liste des groupes, puis touchez « Supprimer mon compte ». Votre adresse e-mail et les groupes que personne d'autre n'a rejoints sont alors effacés. Dans les groupes partagés, votre nom et les dépenses restent visibles pour les autres membres.</p>
      <p>Un groupe ou une dépense supprimés disparaissent de l'app, mais restent dans notre base de données. Pour les effacer complètement, ou pour supprimer votre compte sans l'app, écrivez à ${contactLink}.</p>

      <h2>Vos droits</h2>
      <p>Vous pouvez demander à consulter, corriger ou supprimer vos données en écrivant à ${contactLink}. Vous pouvez aussi déposer une réclamation auprès de la CNIL.</p>`,
  },
};

export const privacyPage = (language: "en" | "fr") => {
  const { title, content } = translations[language];

  return `<!doctype html>
<html lang="${language}">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${title}</title>
    <style>
      :root { color-scheme: light dark; }
      body { max-width: 640px; margin: 0 auto; padding: 24px; font: 17px/1.5 system-ui, sans-serif; }
      h1 { line-height: 1.2; }
      h2 { margin-top: 32px; font-size: 20px; }
    </style>
  </head>
  <body>
    <h1>${title}</h1>
    ${content}
  </body>
</html>
`;
};
