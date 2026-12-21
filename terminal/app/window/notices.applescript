-- hearth code's notices, sent by an app of its own so macOS shows them with hearth code's icon (21 Dec 2026).
-- Started by terminal/src/window/notices.mjs with the words in its environment. Started without any, it was a notice
-- being clicked: hearth code's window comes to the front, if one is open. Built by build.sh.
on run
	set noticeText to do shell script "printf %s \"$NOTICE_TEXT\""
	if noticeText is "" then
		do shell script "pgrep -f '[h]earth-code-window' >/dev/null && open -b dev.hearth-code.window || true"
	else
		set noticeTitle to do shell script "printf %s \"$NOTICE_TITLE\""
		set noticeSound to do shell script "printf %s \"$NOTICE_SOUND\""
		display notification noticeText with title noticeTitle sound name noticeSound
		delay 1 -- it must still be running when macOS takes the notice
	end if
end run
