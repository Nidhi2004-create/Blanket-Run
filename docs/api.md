# Blanket Run: API Contract

**Owner:** Person B (prepared with Person A and shared with Person C)  
**Status:** DRAFT v1. If anything changes, inform the group immediately.

## General rules

- **Base URL:** `https://<api-id>.execute-api.ap-south-1.amazonaws.com/Prod` (Person A will share the actual URL). The frontend will get this URL from `VITE_API_URL`. Do not add a slash at the end.
- **Format:** All requests and responses use JSON. For POST and PUT requests, send `Content-Type: application/json`.
- **CORS:** Every route, including error responses, must return `Access-Control-Allow-Origin`. Every route must also handle `OPTIONS` requests.
- **IDs:** `pickupId` and `requestId` are UUIDs created by the backend using `crypto.randomUUID()`. The frontend must not create IDs.
- **Timestamps:** Use ISO 8601 format in UTC, for example: `2026-12-18T14:30:00.000Z`.
- **Allowed item types:** Only `"blanket"` or `"jacket"`.
- **Allowed quantity:** Must be a positive whole number (1 or more).

### Error format

All errors must follow the same format. This makes it easy for the frontend to display the error message.

```json
{ "error": "Human-readable message" }
```

| Status | Meaning                                                                                |
| ------ | -------------------------------------------------------------------------------------- |
| 400    | Invalid input (missing field, wrong data type, negative quantity or invalid item type) |
| 403    | Action not allowed (for example, another volunteer tries to deliver a bundle)          |
| 404    | Record not found                                                                       |
| 409    | Conflict (bundle already claimed or wrong status)                                      |
| 500    | Server error                                                                           |

---

## Data models

### Pickup

| Field             | Type           | Notes                                                      |
| ----------------- | -------------- | ---------------------------------------------------------- |
| `pickupId`        | string         | Unique UUID (used as the table key)                        |
| `itemType`        | string         | `"blanket"` or `"jacket"`                                  |
| `quantity`        | number         | Positive whole number                                      |
| `collectionPoint` | string         | Name of the collection point                               |
| `area`            | string         | Local area name, for example `"Arera Colony"`              |
| `status`          | string         | `"available"`, `"claimed"` or `"delivered"`                |
| `createdAt`       | string         | Time when the pickup is created                            |
| `claimedBy`       | string or null | Name of the volunteer who claimed it                       |
| `claimedAt`       | string or null | Time when it was claimed                                   |
| `requestId`       | string or null | ID of the shelter request linked to this pickup            |
| `requestVersion`  | number or null | Version of the shelter request when the pickup was claimed |
| `deliveredAt`     | string or null | Time when the pickup was delivered                         |

### Request

| Field         | Type   | Notes                                                                      |
| ------------- | ------ | -------------------------------------------------------------------------- |
| `requestId`   | string | Unique UUID (used as the table key)                                        |
| `shelterName` | string | Name of the shelter                                                        |
| `itemType`    | string | `"blanket"` or `"jacket"`                                                  |
| `quantity`    | number | Positive whole number                                                      |
| `area`        | string | Area where the shelter is located                                          |
| `neededBy`    | string | Date and time when the shelter needs the items                             |
| `status`      | string | `"open"` or `"cancelled"`                                                  |
| `version`     | number | Starts at 1 and increases by 1 whenever the request is edited or cancelled |
| `createdAt`   | string | Time when the request was created                                          |
| `updatedAt`   | string | Time when the request was last updated                                     |

---

## Pickups

### GET /pickups

Gets the list of donations. This API is used on the Volunteer page (Available Pickups and My Pickups) and the Collection Point page.

**Query parameters (all optional):**

| Param             | Example                                              | Meaning                                                                           |
| ----------------- | ---------------------------------------------------- | --------------------------------------------------------------------------------- |
| `status`          | `available` (default), `claimed`, `delivered`, `all` | Shows pickups based on their status                                               |
| `area`            | `Arera Colony`                                       | Shows only pickups from this area                                                 |
| `claimedBy`       | `Ravi`                                               | Shows pickups claimed by this volunteer. Use with `status=claimed` for My Pickups |
| `collectionPoint` | `Hamidia Hall`                                       | Shows only pickups added by this collection point                                 |

**Request body:** None.

**200 response:**

```json
{
  "pickups": [
    {
      "pickupId": "b1c2d3e4-0000-4000-8000-000000000001",
      "itemType": "blanket",
      "quantity": 10,
      "collectionPoint": "Hamidia Hall",
      "area": "Arera Colony",
      "status": "available",
      "createdAt": "2026-12-18T09:00:00.000Z",
      "claimedBy": null,
      "claimedAt": null,
      "requestId": null,
      "requestVersion": null,
      "deliveredAt": null
    }
  ]
}
```

If there are no pickups, return `{ "pickups": [] }` with status 200. An empty list is not an error.

**Errors:** 400 if `status` has an invalid value; 500 for a server error.

---

### POST /pickups

Creates a new donation bundle. Used on the Collection Point page.

**Request body:**

```json
{
  "itemType": "blanket",
  "quantity": 10,
  "collectionPoint": "Hamidia Hall",
  "area": "Arera Colony"
}
```

All four fields are required.

**201 response:** Returns the newly created Pickup with all its fields. Its status will be `"available"` and fields related to claiming and delivery will initially be null.

**Errors:**

- 400 `"itemType must be 'blanket' or 'jacket'"`
- 400 `"quantity must be a positive number"`
- 400 `"collectionPoint and area are required"`
- 500 server error

---

### POST /pickups/claim

Allows a volunteer to claim a donation bundle.

**Important:** Only one volunteer can successfully claim the same bundle.

**Request body:**

```json
{
  "pickupId": "b1c2d3e4-0000-4000-8000-000000000001",
  "volunteerName": "Ravi",
  "requestId": "r9f8e7d6-0000-4000-8000-000000000042"
}
```

All three fields are required.

`requestId` is the ID of the shelter request for which the volunteer is delivering the donation.

The backend checks the shelter request's current version and saves that version with the pickup.

**200 response:** Returns the updated Pickup.

```json
{
  "pickup": {
    "pickupId": "b1c2d3e4-0000-4000-8000-000000000001",
    "status": "claimed",
    "claimedBy": "Ravi",
    "claimedAt": "2026-12-18T10:15:00.000Z",
    "requestId": "r9f8e7d6-0000-4000-8000-000000000042",
    "requestVersion": 1
  }
}
```

(The actual response contains all Pickup fields. Only some fields are shown here to keep the example short.)

**Errors:**

- 400 if `pickupId`, `volunteerName` or `requestId` is missing.
- 404 if the pickup or shelter request does not exist.
- **409 `"Someone just claimed this bundle."`**: Another volunteer has already claimed the pickup. The frontend should display "already claimed" and refresh the list.
- 409 `"This request is no longer open."`: The shelter has cancelled its request.
- 500 server error.

---

### POST /pickups/deliver

Allows the volunteer who claimed a bundle to mark it as delivered.

**Request body:**

```json
{
  "pickupId": "b1c2d3e4-0000-4000-8000-000000000001",
  "volunteerName": "Ravi"
}
```

**200 response:** Returns the updated Pickup with status `"delivered"` and `deliveredAt` filled with the delivery time.

```json
{ "pickup": { "...full Pickup with status delivered and deliveredAt set" } }
```

**Errors:**

- 400 if required fields are missing.
- 403 `"Only the volunteer who claimed this bundle can deliver it."`
- 404 if the pickup does not exist.
- 409 `"This bundle is not in claimed status."` (It is still available or has already been delivered.)
- 500 server error.

---

## Requests

### GET /requests

Gets the list of shelter requests. This API is used on the Shelter page and by the Volunteer page to show changed-request warnings and available shelter requests.

**Query parameters (all optional):**

| Param         | Example                              | Meaning                                |
| ------------- | ------------------------------------ | -------------------------------------- |
| `status`      | `open` (default), `cancelled`, `all` | Shows requests based on their status   |
| `shelterName` | `Asha Niketan`                       | Shows only requests from this shelter  |
| `itemType`    | `blanket`                            | Shows only requests for this item type |

Results are arranged from newest to oldest (based on `createdAt`).

**Request body:** None.

**200 response:**

```json
{
  "requests": [
    {
      "requestId": "r9f8e7d6-0000-4000-8000-000000000042",
      "shelterName": "Asha Niketan",
      "itemType": "blanket",
      "quantity": 15,
      "area": "Shahpura",
      "neededBy": "2026-12-19T18:00:00.000Z",
      "status": "open",
      "version": 1,
      "createdAt": "2026-12-18T08:00:00.000Z",
      "updatedAt": "2026-12-18T08:00:00.000Z"
    }
  ]
}
```

**Note for Person C (changed-need banner):** Use `status=all` when checking request versions. This ensures cancelled requests are also returned, so the frontend can detect that their version has changed.

**Errors:** 400 if `status` or `itemType` has an invalid value; 500 server error.

---

### POST /requests

Allows a shelter to create a new request for blankets or jackets.

**Request body:**

```json
{
  "shelterName": "Asha Niketan",
  "itemType": "blanket",
  "quantity": 15,
  "area": "Shahpura",
  "neededBy": "2026-12-19T18:00:00.000Z"
}
```

All five fields are required.

**201 response:** Returns the newly created Request with all its fields. Its initial status will be `"open"` and its version will be `1`.

**Errors:**

- 400 `"shelterName, area and neededBy are required"`
- 400 `"itemType must be 'blanket' or 'jacket'"`
- 400 `"quantity must be a positive number"`
- 500 server error.

---

### PUT /requests/{id}

Allows a shelter to change its required quantity or cancel its request.

**Important:** Every successful update increases the `version` by 1.

**Path:** `{id}` is the `requestId` of the shelter request.

**Request body:** Send at least one field that you want to change.

Change quantity:

```json
{ "quantity": 8 }
```

Cancel request:

```json
{ "status": "cancelled" }
```

Allowed fields:

- `quantity`: Must be a positive number.
- `neededBy`: Must be an ISO timestamp.
- `status`: Only the value `"cancelled"` is allowed.

**200 response:** Returns the updated Request. Its version increases by 1 and `updatedAt` gets the latest update time.

```json
{
  "request": {
    "requestId": "r9f8e7d6-0000-4000-8000-000000000042",
    "shelterName": "Asha Niketan",
    "itemType": "blanket",
    "quantity": 8,
    "area": "Shahpura",
    "neededBy": "2026-12-19T18:00:00.000Z",
    "status": "open",
    "version": 2,
    "createdAt": "2026-12-18T08:00:00.000Z",
    "updatedAt": "2026-12-18T11:30:00.000Z"
  }
}
```

**Errors:**

- 400 if the request body is empty, contains no allowed fields or has invalid values.
- 404 if the request does not exist.
- 409 `"This request is already cancelled."`
- 500 server error.

---

## Planned for Saturday: redirect suggestion

If a shelter cancels its request or reduces the required quantity after a volunteer has claimed a pickup, the volunteer should be shown other open requests for the same item. The nearest area should appear first.

**Suggested approach (confirm with Person A and Person C before implementing):**

Use the existing API:

`GET /pickups?claimedBy=Ravi&status=claimed`

Add an optional `redirectSuggestions` list to each pickup whose shelter request was cancelled or whose quantity was reduced.

Each suggestion will contain a complete open Request.

No new API route is required. The total number of routes will remain seven.

---

## Route summary

| Method | Path             | Lambda        | Purpose                                                   |
| ------ | ---------------- | ------------- | --------------------------------------------------------- |
| GET    | /pickups         | listPickups   | Get the list of donations                                 |
| POST   | /pickups         | createPickup  | Add a new donation                                        |
| POST   | /pickups/claim   | claimPickup   | Allow a volunteer to claim a donation (conditional write) |
| POST   | /pickups/deliver | deliverPickup | Mark a donation as delivered                              |
| GET    | /requests        | listRequests  | Get the list of shelter requests                          |
| POST   | /requests        | createRequest | Allow a shelter to create a request                       |
| PUT    | /requests/{id}   | updateRequest | Edit or cancel a request and increase its version by 1    |

## Change log

| Date   | Change      | Announced to |
| ------ | ----------- | ------------ |
| Dec 17 | First draft | A, C         |
