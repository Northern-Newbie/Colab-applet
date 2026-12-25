@echo off
title Download MiniMax H3 PRISM to Google Drive (Colab CPU)
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0..\scripts\run_colab_download_prism.ps1" -Filename "Minimax-h3_Singularity_x_10Eros-Max_PRISM_int8.safetensors"
pause
