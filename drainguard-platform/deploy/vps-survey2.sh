#!/usr/bin/env bash
# Second read-only look: how the other apps run, runtimes, MySQL access, SELinux. Changes nothing.
echo "== process owners"; for p in 1033539 162326 152197 2799004 8746; do echo "--- $p"; ps -o user=,cmd= -p $p 2>/dev/null | cut -c1-160; readlink /proc/$p/cwd 2>/dev/null; cat /proc/$p/cgroup 2>/dev/null | grep -oE '[^/]+\.service' | head -1; done
echo "== pm2"; command -v pm2 && pm2 ls 2>&1 | head -20
echo "== systemd app units"; systemctl list-units --type=service --state=running --no-pager --no-legend | grep -viE 'systemd|dbus|polkit|chronyd|crond|firewalld|NetworkManager|sshd|getty|auditd|rsyslog|tuned|irqbalance|user@|gssproxy|lvm|udisks|cockpit|kdump|rpcbind|atd|qemu|sssd|smartd|mcelog|dnf|packagekit' 
echo "== runtimes"; node -v 2>&1; npm -v 2>&1; command -v bun; python3 -V 2>&1; ls /usr/bin/python3.* 2>/dev/null; dnf list --installed 'python3.1*' 2>/dev/null | tail -n +2 | head; git --version 2>&1
echo "== mysql"; mysql --version 2>&1; mysql -uroot -e "select current_user(), version();" 2>&1 | head -3; ls -la /root/.my.cnf 2>&1; mysql -uroot -e "show databases;" 2>&1 | head -30
echo "== selinux"; getenforce 2>&1; getsebool httpd_can_network_connect 2>&1
echo "== dnf repos"; dnf repolist 2>&1 | head -20
echo "== free ports check"; for p in 80 443 3110 8110; do ss -tln "( sport = :$p )" | tail -n +2 | grep -q . && echo "$p USED" || echo "$p free"; done
echo "== SURVEY2 DONE"
