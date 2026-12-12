// PUT/DELETE /me/list/{id} → My List
import { api, ok, profileId, HttpError } from '../lib/http.js';
import { setListed, getVideo } from '../lib/repo.js';

export const handler = api(async (event) => {
  const pid = profileId(event);
  if (!pid) throw new HttpError(401, 'X-Profile-Id header required');
  const id = event.pathParameters?.id;
  if (!/^[a-z0-9]{6,32}$/.test(id || '')) throw new HttpError(400, 'Invalid id');

  const listed = event.httpMethod === 'PUT';
  if (listed && !(await getVideo(id))) throw new HttpError(404, 'Video not found');
  await setListed(pid, id, listed);
  return ok({ id, listed });
});
