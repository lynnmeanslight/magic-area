// LiteSVM only. Accept the SDK's delegation CPI, leaving the match delegated.
// Tests inject the terminal state separately to simulate the ER's commit.
// Rebuild from this directory with Solana platform-tools v1.58 llvm/bin on PATH.
// clang -target sbf -O2 -fPIC -c delegation.c -o /tmp/ma-delegation.o
// ld.lld -shared -e entrypoint --gc-sections -z notext -o delegation.so /tmp/ma-delegation.o
unsigned long entrypoint(unsigned char *args) { return 0; }
