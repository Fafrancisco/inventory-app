import { useEffect, useRef, useState } from 'react';
import { Alert, Text, View } from 'react-native';
import { Button, Field, UI } from '../controls';
import { s } from '../inventory/theme';
import { currentWorkspace, exchangeVault } from '../google';
import { pick, pending, forgetFile } from './picker';
import { knownKey, newKey, readVault, writeVault, rememberKey } from './vault';
import { annual, type Batch } from './annual';
import { attach, combine, type Folders } from './archive';
import { dateOf, day, type History } from './consolidate';
import type { Connection } from './ais';
const money = (n: number) =>
  new Intl.NumberFormat('pt-PT', { style: 'currency', currency: 'EUR' }).format(
    n / 100,
  );
const errors: Record<string, string> = {
  partial: 'Há uma consulta parcial. Atualiza os movimentos antes de guardar.',
  key: 'A chave não abriu o cofre. Introduz a chave original.',
  conflict:
    'Outro dispositivo alterou o cofre. Fecha e volta a abrir antes de repetir.',
  overlap:
    'Já existe um extrato neste intervalo. Revê os lotes antes de importar.',
  repeat: 'Este extrato já foi importado.',
  balance: 'Os saldos não conferem. Importação bloqueada.',
  ab: 'Para o ActivoBank escolhe o texto com colunas (.txt), CSV ou XLSX. Este leitor não abre o PDF protegido.',
  size: 'Limite de tamanho atingido. O ficheiro de entrada deve ter até 2 MB.',
  bank: 'O banco do extrato não coincide com a seleção.',
  access:
    'Não foi possível confirmar o acesso ao cofre. Verifica a sessão e a ligação.',
  stale:
    'A consulta guardada é mais recente. Atualiza o banco antes de repetir.',
};
export function PersonalVault({
  uid,
  device,
  links,
  history,
  folders,
  change,
}: {
  uid: string;
  device: string;
  links: Connection[];
  history: History;
  folders: Folders;
  change: (v: Folders) => void;
}) {
  const options = links.flatMap((x) =>
    x.accounts.flatMap((a, i) =>
      a.scope && /^[a-f0-9]{32}$/.test(a.scope)
        ? [{ scope: a.scope, label: x.bank + ' · ' + (i + 1), x, a }]
        : [],
    ),
  );
  const file =
    pending?.uid === uid &&
    pending.scope?.startsWith('annual.') &&
    pending.expires > Date.now()
      ? pending
      : undefined;
  const [scope, choose] = useState(file?.scope?.slice(7) ?? ''),
    [key, secret] = useState(''),
    [input, type] = useState(''),
    [rev, revision] = useState(-1),
    [busy, wait] = useState(false),
    [message, say] = useState(''),
    [creating, create] = useState(false),
    [draft, review] = useState<Batch | null>(null),
    [show, reveal] = useState(false),
    [prompt, ask] = useState(false);
  const life = useRef(false),
    working = useRef(false);
  useEffect(() => {
    life.current = true;
    return () => {
      life.current = false;
    };
  }, []);
  const item = options.find((o) => o.scope === scope);
  const folder = item
    ? (folders[scope] ?? {
        bank: item.x.bank,
        imports: [],
        updated: 0,
        feed: [],
      })
    : undefined;
  const active = () => life.current && currentWorkspace()?.scope.userId === uid;
  async function run(task: () => Promise<void>) {
    if (!active() || working.current) return;
    working.current = true;
    wait(true);
    say('');
    try {
      await task();
    } catch (e) {
      if (active())
        say(
          errors[e instanceof Error ? e.message : ''] ??
            'Não foi possível concluir. Confirma o formato e volta a abrir o cofre antes de repetir.',
        );
    } finally {
      working.current = false;
      if (active()) wait(false);
    }
  }
  async function open(candidate: string) {
    if (!candidate) {
      ask(true);
      return;
    }
    if (!/^[a-f0-9]{64}$/.test(candidate)) throw Error('key');
    const r = await readVault(uid, candidate);
    if (!active()) return;
    if (!r.rev && !creating) {
      ask(true);
      say('Ainda não há um cofre. Escolhe Criar cofre.');
      return;
    }
    if (r.rev === 0) {
      await rememberKey(uid, device, candidate);
      if (!active()) return;
      r.rev = await writeVault(uid, candidate, 0, {});
    } else await rememberKey(uid, device, candidate);
    if (!active()) return;
    secret(candidate);
    revision(r.rev);
    change(r.folders);
    ask(false);
    create(false);
    type('');
    reveal(false);
  }
  async function save(next: Folders) {
    if (!active() || !key || rev < 1) return;
    const v = await writeVault(uid, key, rev, next);
    if (active()) {
      change(next);
      revision(v);
      review(null);
      say('Guardado no cofre pessoal.');
    }
  }
  function sync() {
    const next = { ...folders };
    for (const o of options) {
      if (!o.x.updated || o.x.problem || o.a.skipped || o.a.partial)
        throw Error('partial');
      const prev = next[o.scope] ?? {
        bank: o.x.bank,
        imports: [],
        feed: [],
        updated: 0,
      };
      if (prev.updated > o.x.updated) throw Error('stale');
      if (prev.updated === o.x.updated) continue;
      const recent =
        history[o.x.bank]?.past.find((p) => p.scope === o.scope)?.rows ??
        o.a.rows;
      const refs = new Set(o.a.rows.map((r) => r.token).filter(Boolean));
      const start = dateOf(o.x.updated - 29 * day);
      const feed = [
        ...o.a.rows,
        ...prev.feed.filter(
          (r) => r.date < start && (!r.token || !refs.has(r.token)),
        ),
      ];
      if (!prev.updated)
        next[o.scope] = { ...prev, updated: o.x.updated, feed: recent };
      else next[o.scope] = { ...prev, updated: o.x.updated, feed };
    }
    return save(next);
  }
  if (!options.length) return null;
  const info =
    draft && folder ? combine({ ...folder, imports: [draft] }) : null;
  return (
    <UI.Card style={{ gap: 12 }}>
      <Text style={s.heading}>Cofre pessoal · LAB</Text>
      {rev < 1 ? (
        <>
          <Text style={s.body}>
            Opcional. Só os dados que confirmares serão sincronizados com o
            Supabase, já cifrados. A chave fica no dispositivo. Guarda uma cópia
            segura para abrires o cofre noutro telemóvel.
          </Text>
          {!prompt ? (
            <Button
              disabled={busy}
              label={
                file
                  ? 'Abrir cofre para rever ficheiro'
                  : 'Abrir ou criar cofre'
              }
              onPress={() =>
                void run(async () => open((await knownKey(uid, device)) || ''))
              }
            />
          ) : (
            <>
              {creating ? (
                <>
                  <Text style={s.body}>
                    Guarda esta chave num gestor de palavras-passe. Se a
                    perderes e mudares de telemóvel, não poderemos recuperar os
                    dados. Não a envies no chat.
                  </Text>
                  <Text selectable style={s.label}>
                    {input}
                  </Text>
                  <Button
                    label="Guardei a chave · Criar cofre"
                    disabled={busy}
                    onPress={() => void run(() => open(input))}
                  />
                </>
              ) : (
                <>
                  <Field
                    label="Chave do cofre existente"
                    value={input}
                    secureTextEntry
                    autoCapitalize="none"
                    autoCorrect={false}
                    onChangeText={type}
                  />
                  <Button
                    label="Recuperar cofre"
                    disabled={busy || !input}
                    onPress={() =>
                      void run(() => open(input.trim().toLowerCase()))
                    }
                  />
                  <Button
                    secondary
                    label="Criar cofre"
                    disabled={busy}
                    onPress={() =>
                      void run(async () => {
                        if ((await exchangeVault(uid, 0, null)).rev)
                          throw Error('key');
                        if (active()) {
                          type(newKey());
                          create(true);
                        }
                      })
                    }
                  />
                </>
              )}
              <Button
                secondary
                disabled={busy}
                label="Cancelar"
                onPress={() => {
                  ask(false);
                  create(false);
                  type('');
                  say('');
                }}
              />
            </>
          )}
        </>
      ) : (
        <>
          <Text style={s.small}>
            Cofre aberto · versão {rev}. Reabre para receber alterações de outro
            dispositivo. As notas pessoais continuam locais.
          </Text>
          <Button
            label="Guardar consultas no cofre"
            disabled={busy}
            onPress={() => void run(sync)}
          />
          <Text style={s.label}>
            Importar extratos · escolhe a conta de destino
          </Text>
          {options.map((o) => (
            <Button
              key={o.scope}
              secondary={scope !== o.scope}
              disabled={busy}
              label={o.label + ' · ' + o.scope.slice(0, 6)}
              onPress={() => {
                choose(o.scope);
                review(null);
                say('');
              }}
            />
          ))}
          {item && folder && (
            <>
              <Text style={s.small}>
                {item.label} · {folder.imports.length} extratos ·{' '}
                {folder.feed.length} movimentos bancários guardados
              </Text>
              {!folders[scope] &&
                Object.entries(folders)
                  .filter(
                    ([id, f]) =>
                      f.bank === item.x.bank &&
                      !options.some((o) => o.scope === id),
                  )
                  .map(([id, f]) => (
                    <Button
                      secondary
                      disabled={busy || !!draft}
                      key={id}
                      label={
                        'Reassociar histórico anterior · ' +
                        id.slice(0, 6) +
                        ' · ' +
                        f.imports.length +
                        ' extratos · ' +
                        f.feed.length +
                        ' mov.'
                      }
                      onPress={() =>
                        Alert.alert(
                          'É a mesma conta?',
                          'Confirma apenas se reconheces a ligação anterior. O histórico passa para ' +
                            item.label +
                            '.',
                          [
                            { text: 'Cancelar' },
                            {
                              text: 'Reassociar',
                              onPress: () =>
                                void run(() => {
                                  const next = { ...folders, [scope]: f };
                                  delete next[id];
                                  return save(next);
                                }),
                            },
                          ],
                        )
                      }
                    />
                  ))}
              {draft ? (
                <View style={s.stack}>
                  <Text style={s.name}>
                    {draft.rows.length} movimentos · {draft.rows[0].date} a{' '}
                    {draft.rows[draft.rows.length - 1].date}
                  </Text>
                  <Text style={s.body}>
                    {draft.opening !== undefined && draft.closing !== undefined
                      ? 'Saldo inicial ' +
                        money(draft.opening) +
                        ' · Final ' +
                        money(draft.closing) +
                        ' · Conferido'
                      : 'Sem validação de saldos neste formato'}
                  </Text>
                  <Text style={s.small}>
                    {info?.matches} correspondências prováveis com consultas
                    guardadas · {info?.ambiguous} ambíguas. Confirma a conta de
                    destino. O extrato tem prioridade em caso de coincidência
                    ambígua.
                  </Text>
                  {draft.rows.slice(0, 3).map((r, i) => (
                    <Text key={i} style={s.small}>
                      {r.date} · {r.description} · {money(r.minor)}
                    </Text>
                  ))}
                  <Button
                    disabled={busy}
                    label={'Confirmar em ' + item.label}
                    onPress={() =>
                      void run(() =>
                        save({ ...folders, [scope]: attach(folder, draft) }),
                      )
                    }
                  />
                  <Button
                    disabled={busy}
                    secondary
                    label="Descartar"
                    onPress={() => review(null)}
                  />
                </View>
              ) : (
                <>
                  <Button
                    disabled={busy}
                    label={
                      file?.scope === 'annual.' + scope
                        ? 'Rever extrato selecionado'
                        : 'Escolher extrato'
                    }
                    onPress={() =>
                      void run(async () => {
                        if (file?.scope !== 'annual.' + scope) {
                          await pick(uid, 0, 'annual.' + scope);
                          if (active())
                            say(
                              'Se necessário, volta a abrir o cofre para rever o ficheiro.',
                            );
                          return;
                        }
                        if (
                          file !== pending ||
                          file.expires <= Date.now() ||
                          file.file.size > 2000000
                        )
                          throw Error('size');
                        forgetFile();
                        const bytes = await file.file.bytes();
                        if (!active()) return;
                        const b = annual(bytes, item.x.bank);
                        attach(folder, b);
                        review(b);
                      })
                    }
                  />
                  {folder.imports.map((b, i) => (
                    <Button
                      key={i}
                      secondary
                      disabled={busy}
                      label={
                        'Reverter · ' +
                        b.rows[0].date +
                        ' · ' +
                        b.rows.length +
                        ' mov.'
                      }
                      onPress={() =>
                        Alert.alert(
                          'Retirar este extrato do cofre?',
                          'Os movimentos recebidos do banco ficam preservados.',
                          [
                            { text: 'Cancelar' },
                            {
                              text: 'Reverter',
                              onPress: () =>
                                void run(() =>
                                  save({
                                    ...folders,
                                    [scope]: {
                                      ...folder,
                                      imports: folder.imports.filter(
                                        (x) => x !== b,
                                      ),
                                    },
                                  }),
                                ),
                            },
                          ],
                        )
                      }
                    />
                  ))}
                </>
              )}
            </>
          )}
          <Button
            disabled={busy}
            secondary
            label={show ? 'Ocultar chave' : 'Mostrar chave de recuperação'}
            onPress={() => reveal(!show)}
          />
          {show && (
            <Text selectable style={s.label}>
              {key}
            </Text>
          )}
          <Button
            disabled={busy}
            secondary
            label="Fechar cofre"
            onPress={() => {
              change({});
              secret('');
              revision(-1);
              review(null);
              reveal(false);
              say('');
            }}
          />
        </>
      )}
      {!!message && (
        <Text accessibilityLiveRegion="polite" style={s.body}>
          {message}
        </Text>
      )}
    </UI.Card>
  );
}
