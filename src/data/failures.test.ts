import { afterEach, describe, it, expect, vi } from 'vitest';
import { clayHazardAt, risksForCommune } from './risks';
import { classify, transitStopsNear } from './transport';
import { environmentAt } from './environment';

const reply = (body: string, status = 200) => vi.fn(async () => new Response(body, { status }));
const use = (f: unknown) => vi.stubGlobal('fetch', f);
afterEach(() => vi.unstubAllGlobals());

describe('a closed service never reads as "nothing there"', () => {
  it('risks: the closure page throws, and the next try succeeds', async () => {
    use(reply('<!doctype html><title>Service fermé</title>'));
    await expect(risksForCommune('75056')).rejects.toThrow();
    await expect(clayHazardAt(2.3, 48.8)).rejects.toThrow();
    use(reply(JSON.stringify({ data: [{ risques_detail: [{ libelle_risque_long: 'Inondation' }] }] })));
    expect((await risksForCommune('75056')).risks).toHaveLength(1);
  });
  it('risks: JSON without data is a failure, an empty list is an answer', async () => {
    use(reply('{"message":"maintenance"}'));
    await expect(risksForCommune('11111')).rejects.toThrow();
    use(reply('{"data":[]}'));
    expect((await risksForCommune('11111')).risks).toEqual([]);
  });
  it('stops: an outage or a timeout inside a 200 answer is not cached', async () => {
    use(reply('busy', 504));
    await expect(transitStopsNear(2.3, 48.8)).rejects.toThrow();
    use(reply('{"elements":[],"remark":"runtime error: Query timed out"}'));
    await expect(transitStopsNear(2.3, 48.8)).rejects.toThrow();
    use(reply('{"elements":[{"lat":48.8,"lon":2.3,"tags":{"name":"Voltaire","railway":"station","station":"subway"}}]}'));
    expect(await transitStopsNear(2.3, 48.8)).toMatchObject([{ name: 'Voltaire', kind: 'subway' }]);
    expect(classify({ railway: 'station' })).toBe('rail');
  });
  it('climate: retried after an outage', async () => {
    use(reply('', 500));
    expect((await environmentAt(2.3, 48.8)).climate.meanTempC).toBeNull();
    use(reply('{"daily":{"temperature_2m_mean":[10,12],"precipitation_sum":[1,2]}}'));
    expect((await environmentAt(2.3, 48.8)).climate.meanTempC).toBe(11);
  });
});
