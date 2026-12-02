import { cookies } from 'next/headers';
import { Chat } from '../components/Chat.tsx';
import { fetchSessionUser } from '../lib/auth.ts';

export const dynamic = 'force-dynamic';

const webUrl = () => process.env.WEB_URL ?? `http://localhost:${process.env.WEB_PORT ?? '5173'}`;

export default async function Page() {
  const session = (await cookies()).get('session')?.value;
  const auth = await fetchSessionUser(session);

  if (auth.status === 'ok') return <Chat userId={auth.user.id} userName={auth.user.name} />;
  return (
    <main>
      <h1>Réservation de salles</h1>
      {auth.status === 'anonymous' ? (
        <p role="alert">
          Connexion requise. <a href={webUrl()}>Connectez-vous à l’application</a>, puis rechargez
          cette page.
        </p>
      ) : (
        <p role="alert">L’API est indisponible : impossible de vérifier votre session.</p>
      )}
    </main>
  );
}
