package main

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"os/exec"
	"slices"
	"strconv"
	"strings"
	"time"
)

var errNoVideoFrame = errors.New("no video frame")

func extractVideoFrame(ffmpeg string, file *os.File) (io.Reader, error) {
	ffmpeg, err := exec.LookPath(ffmpeg)
	if err != nil {
		return nil, errNoVideoFrame
	}
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()

	input := []string{"-threads", "1", "-max_pixels", "40000000", "-f", "mov", "-enable_drefs", "0", "-protocol_whitelist", "fd", "-i", "fd:"}
	run := func(args []string) ([]byte, error) {
		if _, err := file.Seek(0, io.SeekStart); err != nil {
			return nil, err
		}
		cmd := exec.CommandContext(ctx, ffmpeg, append([]string{"-nostdin"}, args...)...)
		cmd.Stdin = file
		return cmd.Output()
	}
	_, inputReportErr := run(append([]string{"-hide_banner", "-v", "info"}, input...))
	seconds := durationFromInputReport(inputReportErr)

	frame := func(seek ...string) ([]byte, error) {
		args := slices.Concat([]string{"-v", "error", "-filter_threads", "1"}, seek, input, []string{
			"-map", "0:V:0", "-frames:v", "1", "-vf", "scale=w='min(1024,iw)':h='min(1024,ih)':force_original_aspect_ratio=decrease",
			"-threads", "1", "-c:v", "png", "-pix_fmt", "rgb24", "-f", "image2pipe", "pipe:1",
		})
		return run(args)
	}
	if seconds > 0 {
		if body, err := frame("-ss", strconv.FormatFloat(seconds*.1, 'f', 6, 64)); err == nil && len(body) != 0 {
			return bytes.NewReader(body), nil
		}
	}
	body, err := frame()
	if err != nil || len(body) == 0 {
		return nil, errNoVideoFrame
	}
	return bytes.NewReader(body), nil
}

func durationFromInputReport(err error) float64 {
	var report *exec.ExitError
	if !errors.As(err, &report) {
		return 0
	}
	for line := range strings.SplitSeq(string(report.Stderr), "\n") {
		value, ok := strings.CutPrefix(line, "  Duration: ")
		if !ok {
			continue
		}
		var hours, minutes int
		var seconds float64
		if _, err := fmt.Sscanf(value, "%d:%d:%f,", &hours, &minutes, &seconds); err == nil &&
			hours >= 0 && minutes >= 0 && minutes < 60 && seconds >= 0 && seconds < 60 {
			return float64(hours)*3600 + float64(minutes)*60 + seconds
		}
		break
	}
	return 0
}

func serveVideoPlaceholder(w http.ResponseWriter, r *http.Request) {
	const icon = `<svg xmlns="http://www.w3.org/2000/svg" width="160" height="90" viewBox="0 0 160 90"><rect width="160" height="90" fill="#26313d"/><circle cx="80" cy="45" r="24" fill="#435464"/><path d="M74 33v24l18-12z" fill="#fff"/></svg>`
	w.Header().Set("Content-Type", "image/svg+xml")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Cache-Control", "no-store")
	http.ServeContent(w, r, "", time.Time{}, strings.NewReader(icon))
}
