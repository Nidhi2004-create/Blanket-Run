# Blanket Run

A winter-relief coordination app connecting **Collection Points**, **Volunteers**, and **Shelters** so donated blankets and jackets reach people who need them.

## Roles

- **Shelter**: Post blanket/jacket requests, edit quantities, cancel open requests, and see which volunteers/teams are helping.
- **Collection Point**: Log available bundles and track whether they are waiting, claimed (by whom/team and for which shelter), or delivered.
- **Volunteer**: Claim available bundles for matching open shelter requests, mark deliveries complete, redirect bundles if a shelter cancels, and optionally coordinate as a team.

## Architecture

- **Frontend**: React 19, Vite, Tailwind CSS 4, `react-router-dom` (`HashRouter`), `react-hot-toast` (hosted on AWS Amplify).
- **Backend**: AWS SAM, Node.js 22 Lambda handlers (CommonJS), API Gateway, DynamoDB (`PickupsTable`, `RequestsTable`).

## Teams

Volunteers can optionally enter a **Team name** (stored in `localStorage` as `volunteerTeam`). Anyone using the same team name (case- and whitespace-insensitive) can view and deliver each other's claimed bundles and see team totals in the **My team** tab. There is no authentication system.

## Running Locally

### Frontend

```bash
cd frontend
npm install
# Set VITE_API_URL in .env (or VITE_USE_MOCK=true for local mock mode)
npm run dev
```

### Backend Deploy (AWS SAM)

```bash
cd Backend
sam build
sam deploy
```
