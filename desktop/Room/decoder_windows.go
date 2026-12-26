package main

import (
	"os/exec"
	"syscall"
)

func hideDecoder(cmd *exec.Cmd) { cmd.SysProcAttr = &syscall.SysProcAttr{HideWindow: true} }
