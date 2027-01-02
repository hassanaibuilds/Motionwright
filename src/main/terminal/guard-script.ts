import { HELPER_SHELL } from './profile'

/** Times the helper goes round in one `end`, and how many numbers on each side of the newest it tries. */
const END_ROUNDS = 20
const BEHIND = 20
const AHEAD = 80

/**
 * Runs inside the lock next to the command, in a shell the command itself may not start (`profile.ts`). macOS
 * lets only this shell stop other programs in the lock, and never one outside it, so nothing the app gets wrong
 * can hit a stranger. It answers on channel 3, which the command does not get:
 * - `ask 1 2 -3`: which of these programs or groups are in the lock (signal 0);
 * - `end 1 2 -3`: stop them, and whatever has a number close to the newest one, again and again: a program that
 *   keeps replacing itself is gone before a list could name it.
 * When the app goes away its input closes, and it stops the last programs it was asked about.
 * It first asks about the app ($3). If it can reach that, the lock is open and it would stop anyone's programs,
 * so it ends and the app hears nothing more. $1 = the guard, $2 = the command.
 */
const HELPER = `
stop() {
  list=$*; round=0
  while [ $round -lt ${END_ROUNDS} ]; do
    kill -9 $list
    ( : ) & n=$!
    near=; i=-${BEHIND}
    while [ $i -lt ${AHEAD} ]; do
      p=$((n + i)); i=$((i + 1))
      [ $p -gt 1 ] && [ $p -ne $$ ] && [ $p -ne $guard ] && near="$near $p"
    done
    kill -9 $near
    round=$((round + 1))
  done
}
guard=$1; command=$2; last=
kill -0 $3 && exit
while read -r word pids; do
  last=$pids
  case $word in
    ask) live=; for p in $pids; do kill -0 "$p" && live="$live $p"; done; echo "live$live" >&3 ;;
    end) stop $pids; echo live >&3 ;;
  esac
done
stop -$command $last
`

/**
 * Starts the command and the helper, and reports the exit code. $1 = command, $2 = largest file in KB,
 * $3 = most programs for this user, $4 = most processor seconds for one program, $5 = the helper's script, $6 = the app. The
 * command leads its own group (`set -m`).
 */
const GUARD = `
exec 5<&0 </dev/null
set -m
( exec /bin/bash -c 'ulimit -c 0; ulimit -f "$2"; ulimit -u "$3"; ulimit -t "$4"; exec /bin/bash -c "$1"' limits "$1" "$2" "$3" "$4" ) 3>&- 5<&- &
command=$!
set +m
echo "command $command" >&3
( exec ${HELPER_SHELL} -c "$5" helper $$ $command $6 ) <&5 2>/dev/null &
echo "helper $!" >&3
wait $command 2>/dev/null
echo "exit $?" >&3
wait
`

export const guardArgs = (command: string, limits: readonly number[]): string[] => [
  '-c',
  GUARD,
  'guard',
  command,
  ...limits.map(String),
  HELPER,
  String(process.pid),
]
