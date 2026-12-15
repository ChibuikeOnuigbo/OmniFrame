// Build with: c++ -std=c++17 -O2 qa/measure-pulses.cpp -o /tmp/measure-pulses
// Run with: ffmpeg -v error -i export.mp4 -vf fps=24,scale=96:54 -pix_fmt gray -f rawvideo - | /tmp/measure-pulses
// Output uses elapsed seconds, mean gray level (0–255), and the fraction of
// pixels at or below gray level 16. A trailing incomplete frame is ignored.

#include <array>
#include <cstddef>
#include <iomanip>
#include <iostream>

#ifdef _WIN32
#include <cstdio>
#include <fcntl.h>
#include <io.h>
#endif

int main() {
#ifdef _WIN32
    if (_setmode(_fileno(stdin), _O_BINARY) == -1) {
        std::cerr << "Could not read stdin in binary mode\n";
        return 1;
    }
#endif

    constexpr int framesPerSecond = 24;
    constexpr std::size_t pixelsPerFrame = 96 * 54;
    constexpr unsigned char darkLevel = 16;

    std::cin.tie(nullptr);
    std::array<unsigned char, pixelsPerFrame> pixels;
    std::cout << "time_seconds,mean_gray,dark_fraction\n"
              << std::fixed << std::setprecision(6);

    std::size_t frameIndex = 0;
    while (std::cin.read(reinterpret_cast<char*>(pixels.data()), pixels.size())) {
        unsigned long graySum = 0;
        std::size_t darkPixels = 0;
        for (const auto gray : pixels) {
            graySum += gray;
            darkPixels += gray <= darkLevel;
        }

        std::cout << static_cast<double>(frameIndex) / framesPerSecond << ','
                  << static_cast<double>(graySum) / pixelsPerFrame << ','
                  << static_cast<double>(darkPixels) / pixelsPerFrame << '\n';
        ++frameIndex;
    }

    std::cout.flush();
    if (std::cin.bad() || !std::cout) {
        std::cerr << "Could not read video samples or write CSV\n";
        return 1;
    }
}
