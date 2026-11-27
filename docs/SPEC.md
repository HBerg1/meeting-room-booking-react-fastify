# SPEC – meeting-room-booking-react-fastify

Application de réservation de salles de réunion entre collègues.

## Utilisateurs

- **Utilisateur** : se connecte, consulte les salles et leur disponibilité, crée / modifie / annule SES réservations.
- **Admin** : tout ce que fait l'utilisateur, plus création / modification / suppression de salles.

## Parcours

1. Connexion (email + mot de passe) → déconnexion.
2. Liste des salles (nom, capacité).
3. Calendrier d'une salle : réservations d'un jour donné (qui, de quand à quand).
4. Création d'une réservation (salle, début, fin, titre). Conflit → message clair indiquant le créneau en conflit.
5. Modification (début, fin, titre) de sa réservation, mêmes règles.
6. Annulation de sa réservation.
7. « Mes réservations » : liste des réservations à venir de l'utilisateur.
8. Admin : créer / renommer / supprimer une salle (suppression refusée s'il existe des réservations futures).

## Règle de non-chevauchement

Deux réservations de la **même salle** ne peuvent pas se chevaucher.

- Intervalles **semi-ouverts** `[début, fin)` : A chevauche B ⇔ `A.début < B.fin ET B.début < A.fin`.
- **Réservations qui se touchent** (fin de A = début de B) : **autorisées**.
- Salles différentes : jamais en conflit.
- Modification : la réservation n’entre pas en conflit avec elle-même (on l'exclut du test).
- **Fuseaux horaires** : l'API ne manipule que des instants UTC (ISO 8601 avec `Z`). Le navigateur affiche et saisit en heure locale. Les tests E2E fixent le fuseau (`timezoneId`).
- **Créneaux passés** : création et modification refusées si `début < maintenant`. Annulation d'une réservation déjà commencée refusée (409).
- **Modification d'une réservation déjà commencée** : refusée, puisque son début est dans le passé (`BOOKING_IN_PAST`). Seul l'auteur modifie sa réservation (`FORBIDDEN` sinon) ; l'admin non plus en v1.
- Autres validations : `fin > début`, durée ≤ 8 h, début et fin alignés sur 15 minutes, titre 1–100 caractères.
- **Concurrence** : une contrainte d'exclusion PostgreSQL (`tstzrange` + `&&`) interdit les chevauchements au niveau de la base ; deux requêtes simultanées ne peuvent pas toutes deux réussir (la perdante reçoit 409).

## Critères de réussite (quoi / pourquoi)

| Critère                                                                                                                                 | Pourquoi              |
| --------------------------------------------------------------------------------------------------------------------------------------- | --------------------- |
| Tests unitaires de la règle couvrant : chevauchement partiel, inclusion, identique, touchant avant/après, autre salle, exclusion de soi | c'est le piège métier |
| Tests d'API : codes 400/401/403/404/409 et format d'erreur uniforme                                                                     | contrat respecté      |
| E2E : connexion ; réservation ; refus de conflit ; annulation ; action admin refusée à un utilisateur                                   | parcours réels        |
| Mots de passe hachés, secret JWT en variable d'environnement, aucun secret dans le dépôt                                                | sécurité de base      |
| CI verte (lint + tests + build, puis E2E)                                                                                               | preuve reproductible  |

## Limites assumées (v1)

Pas d'inscription en ligne (comptes créés par seed), pas de réservation récurrente, pas d'e-mails, pas de gestion de fuseau par salle, pas de rôle « admin annule les réservations des autres ».
