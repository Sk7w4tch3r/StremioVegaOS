#include "TorrentEngine.h"
#include <cstdlib>
#include <memory>
#include <thread>
#include <functional>
extern "C" char* DiscoverReceivers();
extern "C" char* CastVideo(char*, char*, int);
extern "C" char* OpenStream(char*, int);
extern "C" char* OpenAt(char*, double, double);
extern "C" void StopStream();
namespace TorrentEngineTurboModule {
TorrentEngine::TorrentEngine() = default;
TorrentEngine::~TorrentEngine() noexcept { StopStream(); }
std::string TorrentEngine::openStream(std::string magnet, double fileIndex) {
  std::unique_ptr<char, decltype(&std::free)> result(OpenStream(magnet.data(), static_cast<int>(fileIndex)), std::free);
  return result ? std::string(result.get()) : "Error: Unable to start local playback";
}
void TorrentEngine::stopStream() { StopStream(); }
}

namespace TorrentEngineTurboModule {
using com::amazon::kepler::turbomodule::Promise;
static Promise background(std::function<char*()> work) {
  return Promise([work = std::move(work)](std::shared_ptr<Promise> promise) {
    std::thread([work, promise]() {
      std::unique_ptr<char, decltype(&std::free)> data(work(), std::free);
      const std::string result = data ? data.get() : "Error: Receiver unavailable.";
      if (result.rfind("Error: ", 0) == 0) promise->reject(result.substr(7));
      else promise->resolve(result);
    }).detach();
  });
}
Promise TorrentEngine::openAt(std::string address, double seconds, double from) {
  return background([address, seconds, from]() mutable { return OpenAt(address.data(), seconds, from); });
}
Promise TorrentEngine::discoverReceivers() { return background(DiscoverReceivers); }
Promise TorrentEngine::castVideo(std::string receiver, std::string url, double seconds) {
  return background([receiver, url, seconds]() mutable {
    return CastVideo(receiver.data(), url.data(), static_cast<int>(seconds));
  });
}
}
